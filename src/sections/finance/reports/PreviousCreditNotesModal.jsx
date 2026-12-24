import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'react-toastify';
import { Bars } from 'react-loader-spinner';
import { FiPlus, FiTrash2 } from 'react-icons/fi';
import {
  useListPreviousCreditNotesQuery,
  useCreatePreviousCreditNotesMutation,
} from '../../../api/services NodeJs/plantationInvoiceApi';
import { useGetEstatesListQuery } from '../../../api/services NodeJs/plantationDashboardApi';

const formatMoney = (n) =>
  Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const monthLabel = (ymd) => {
  const m = String(ymd || '').match(/^(\d{4})-(\d{2})/);
  return m ? `${MONTHS_SHORT[Number(m[2]) - 1]} ${m[1]}` : '-';
};

/**
 * Previous credit notes must be before the ledger start (Nov 2026). Newest first: Oct 2026, Sep 2026, ...
 * Dropdown instead of a native month input so later months cannot be picked at all.
 */
const LAST_PREVIOUS_MONTH = new Date(2026, 9, 1); // October 2026
const buildMonthOptions = () => {
  const list = [];
  for (let i = 0; i < 36; i += 1) {
    const d = new Date(LAST_PREVIOUS_MONTH.getFullYear(), LAST_PREVIOUS_MONTH.getMonth() - i, 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    list.push({ value: `${y}-${m}`, label: `${MONTHS_FULL[d.getMonth()]} ${y}` });
  }
  return list;
};

const emptyRow = () => ({ key: `${Date.now()}-${Math.random()}`, cn_no: '', month: '', amount: '' });

/**
 * Temporary: enter credit notes issued before the system (CN1 - CN46) with their remaining balance,
 * so they can be used as payment on later invoices (Pay with credit note, M+2 rule).
 */
export default function PreviousCreditNotesModal({ plantations = [], initialPlantationId = '', onClose }) {
  const [plantationId, setPlantationId] = useState(initialPlantationId ? String(initialPlantationId) : '');
  const [estateId, setEstateId] = useState('');
  const [rows, setRows] = useState([emptyRow()]);
  const monthOptions = useMemo(buildMonthOptions, []);

  const plantation = plantations.find((p) => String(p.id) === String(plantationId));
  const estateMode = plantation != null && Number(plantation.plantation_invoicing) === 0;

  const { data: estatesPayload, isFetching: estatesLoading } = useGetEstatesListQuery(plantationId, {
    skip: !plantationId || !estateMode,
  });
  const estates = useMemo(() => {
    const raw = estatesPayload?.data ?? estatesPayload;
    return Array.isArray(raw) ? raw : [];
  }, [estatesPayload]);

  const ready = Boolean(plantationId) && (!estateMode || Boolean(estateId));
  const { data: existing = [], isFetching: existingLoading } = useListPreviousCreditNotesQuery(
    { plantation_id: plantationId, estate_id: estateMode ? estateId : undefined },
    { skip: !ready, refetchOnMountOrArgChange: true }
  );
  const [createPrevious, { isLoading: saving }] = useCreatePreviousCreditNotesMutation();

  useEffect(() => {
    setEstateId('');
  }, [plantationId]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const updateRow = (key, field, value) =>
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, [field]: value } : r)));
  const removeRow = (key) => setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.key !== key) : prev));

  // One credit note per account per month: months that already have one cannot be added again.
  const existingByMonth = useMemo(() => {
    const map = new Map();
    existing.forEach((cn) => {
      const key = String(cn.period_start || '').slice(0, 7);
      if (key && !map.has(key)) map.set(key, cn);
    });
    return map;
  }, [existing]);
  const conflictOf = (row) => {
    if (!row.month) return null;
    const found = existingByMonth.get(row.month);
    if (found) return `${found.invoice_no} already exists for this month`;
    if (rows.some((o) => o.key !== row.key && o.month === row.month)) return 'Month used in another row';
    return null;
  };
  const hasConflict = rows.some((r) => conflictOf(r));

  const total = rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const scopeName = estateMode
    ? `${estates.find((e) => String(e.id) === String(estateId))?.estate || 'estate'} (${plantation?.plantation || ''})`
    : plantation?.plantation || '';

  const save = async () => {
    const entries = rows
      .filter((r) => r.cn_no || r.month || r.amount)
      .map((r) => ({
        cn_no: `CN${String(r.cn_no).replace(/^CN/i, '').trim()}`,
        month: r.month,
        amount: Number(r.amount),
      }));
    if (!entries.length) {
      toast.error('Add at least one credit note');
      return;
    }
    const bad = entries.findIndex((e) => !/^CN\d+$/.test(e.cn_no) || !e.month || !(e.amount > 0));
    if (bad >= 0) {
      toast.error(`Row ${bad + 1}: fill CN number, month and balance`);
      return;
    }
    if (hasConflict) {
      toast.error('Remove the months that already have a credit note');
      return;
    }
    try {
      const res = await createPrevious({
        plantation_id: Number(plantationId),
        estate_id: estateMode ? Number(estateId) : undefined,
        entries,
      }).unwrap();
      toast.success(`Saved ${(res?.created || []).map((c) => c.invoice_no).join(', ')} for ${scopeName}`);
      setRows([emptyRow()]);
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Could not save previous credit notes');
    }
  };

  return createPortal(
    <div className="plantation-invoice-modal-overlay" role="presentation" onClick={onClose}>
      <div
        className="plantation-invoice-modal inv-flow-page inv-prev-cn"
        role="dialog"
        aria-modal="true"
        aria-labelledby="inv-prev-cn-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="plantation-invoice-modal-header">
          <div>
            <h3 id="inv-prev-cn-title" style={{ margin: 0 }}>
              Add previous credit notes
            </h3>
            <small className="inv-prev-cn-sub">
              Pre-system credit notes (CN1 - CN46), months before November 2026. Enter the balance still left. It
              becomes selectable in &quot;Pay with credit note&quot; on invoices 2 months later or after.
            </small>
          </div>
          <button type="button" className="plantation-invoice-modal-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>

        <div className="plantation-invoice-modal-body">
          <div className={`inv-prev-cn-scope ${estateMode ? 'inv-prev-cn-scope--two' : ''}`}>
            <div className="inv-field">
              <label htmlFor="prev-cn-plantation">Plantation</label>
              <select id="prev-cn-plantation" value={plantationId} onChange={(e) => setPlantationId(e.target.value)}>
                <option value="">Select plantation…</option>
                {plantations.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.plantation}
                    {Number(p.plantation_invoicing) === 0 ? ' (per estate)' : ''}
                  </option>
                ))}
              </select>
            </div>
            {estateMode ? (
              <div className="inv-field">
                <label htmlFor="prev-cn-estate">Estate (billed per estate)</label>
                <select
                  id="prev-cn-estate"
                  value={estateId}
                  onChange={(e) => setEstateId(e.target.value)}
                  disabled={estatesLoading}
                >
                  <option value="">{estatesLoading ? 'Loading estates…' : 'Select estate…'}</option>
                  {estates.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.estate}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>

          {!ready ? (
            <div className="inv-prev-cn-empty">
              {plantationId ? 'Select the estate this plantation is billed to.' : 'Select a plantation to start.'}
            </div>
          ) : (
            <>
              <section className="inv-prev-cn-card">
                <div className="inv-prev-cn-card-head">
                  <h4>Credit notes already recorded</h4>
                  <span>{scopeName}</span>
                </div>
                {existingLoading ? (
                  <div className="inv-loading" style={{ padding: '12px 0' }}>
                    <Bars height={22} width={22} color="#1d4ed8" ariaLabel="loading" />
                  </div>
                ) : existing.length === 0 ? (
                  <p className="inv-prev-cn-none">No credit notes recorded yet for this account.</p>
                ) : (
                  <table className="inv-prev-cn-table">
                    <thead>
                      <tr>
                        <th>Credit note</th>
                        <th>Month</th>
                        <th>Balance</th>
                        <th>Used</th>
                        <th>Left</th>
                      </tr>
                    </thead>
                    <tbody>
                      {existing.map((cn) => (
                        <tr key={cn.id}>
                          <td>
                            <span className="inv-prev-cn-pill">{cn.invoice_no}</span>
                            {cn.previous ? <em className="inv-prev-cn-tag">manual</em> : null}
                          </td>
                          <td>{monthLabel(cn.period_start)}</td>
                          <td>{formatMoney(cn.credit_amount)}</td>
                          <td>{formatMoney(cn.credit_used)}</td>
                          <td className="is-left">{formatMoney(cn.credit_remaining)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>

              <section className="inv-prev-cn-card">
                <div className="inv-prev-cn-card-head">
                  <h4>New entries</h4>
                  <span>CN1 – CN46</span>
                </div>
                <div className="inv-prev-cn-rows">
                  <div className="inv-prev-cn-row inv-prev-cn-row--head">
                    <span>Credit note no</span>
                    <span>Billing month</span>
                    <span>Balance (LKR)</span>
                    <span />
                  </div>
                  {rows.map((r) => (
                    <React.Fragment key={r.key}>
                    <div className="inv-prev-cn-row">
                      <div className="inv-prev-cn-no">
                        <span>CN</span>
                        <input
                          type="number"
                          min="1"
                          max="46"
                          step="1"
                          value={r.cn_no}
                          onChange={(e) => updateRow(r.key, 'cn_no', e.target.value)}
                          placeholder="1 - 46"
                          aria-label="Credit note number"
                        />
                      </div>
                      <select
                        value={r.month}
                        onChange={(e) => updateRow(r.key, 'month', e.target.value)}
                        aria-label="Credit note month"
                        className={conflictOf(r) ? 'is-invalid' : ''}
                      >
                        <option value="">Select month…</option>
                        {monthOptions.map((m) => {
                          const taken = existingByMonth.get(m.value);
                          const usedElsewhere = rows.some((o) => o.key !== r.key && o.month === m.value);
                          return (
                            <option key={m.value} value={m.value} disabled={Boolean(taken) || usedElsewhere}>
                              {m.label}
                              {taken ? ` — ${taken.invoice_no} already added` : usedElsewhere ? ' — in another row' : ''}
                            </option>
                          );
                        })}
                      </select>
                      <div className="inv-prev-cn-amt">
                        <span>LKR</span>
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={r.amount}
                          onChange={(e) => updateRow(r.key, 'amount', e.target.value)}
                          placeholder="0.00"
                          aria-label="Credit balance"
                        />
                      </div>
                      <button
                        type="button"
                        className="inv-prev-cn-del"
                        onClick={() => removeRow(r.key)}
                        disabled={rows.length === 1}
                        aria-label="Remove row"
                        title="Remove row"
                      >
                        <FiTrash2 />
                      </button>
                    </div>
                    {conflictOf(r) ? <div className="inv-prev-cn-warn">{conflictOf(r)}. Pick another month.</div> : null}
                    </React.Fragment>
                  ))}
                </div>
                <button
                  type="button"
                  className="inv-prev-cn-add"
                  onClick={() => setRows((prev) => [...prev, emptyRow()])}
                >
                  <FiPlus /> Add another row
                </button>
              </section>
            </>
          )}
        </div>

        <footer className="plantation-invoice-modal-footer inv-prev-cn-footer">
          {ready ? (
            <div className="inv-prev-cn-total">
              <span>Total to add</span>
              <strong>LKR {formatMoney(total)}</strong>
            </div>
          ) : (
            <span />
          )}
          <div className="inv-prev-cn-actions">
            <button type="button" className="plantation-invoice-btn plantation-invoice-btn-secondary" onClick={onClose} disabled={saving}>
              Close
            </button>
            <button
              type="button"
              className="plantation-invoice-btn plantation-invoice-btn-primary"
              onClick={() => void save()}
              disabled={!ready || saving || hasConflict}
            >
              {saving ? 'Saving…' : 'Save credit notes'}
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body
  );
}
