import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'react-toastify';
import { Bars } from 'react-loader-spinner';
import { FiPlus, FiTrash2 } from 'react-icons/fi';
import {
  useListPreviousInvoiceSettlementsQuery,
  useCreatePreviousInvoiceSettlementsMutation,
  useVoidPreviousInvoiceSettlementMutation,
} from '../../../api/services NodeJs/plantationInvoiceApi';
import { useGetEstatesListQuery } from '../../../api/services NodeJs/plantationDashboardApi';

const formatMoney = (n) =>
  Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const monthLabel = (ymd) => {
  const m = String(ymd || '').match(/^(\d{4})-(\d{2})/);
  return m ? `${MONTHS_SHORT[Number(m[2]) - 1]} ${m[1]}` : '-';
};

const todayYmd = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const emptyRow = () => ({
  key: `${Date.now()}-${Math.random()}`,
  credit_note_id: '',
  amount: '',
  previous_invoice_no: '',
  settlement_date: todayYmd(),
});

/**
 * Temporary: leftover credit-note balance settled against previous invoices.
 * The ledger shows "Settled with previous invoices" and the invoice number entered here.
 */
export default function PreviousInvoiceSettlementsModal({ plantations = [], initialPlantationId = '', onClose }) {
  const [plantationId, setPlantationId] = useState(initialPlantationId ? String(initialPlantationId) : '');
  const [estateId, setEstateId] = useState('');
  const [rows, setRows] = useState([emptyRow()]);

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
  const { data, isFetching, error } = useListPreviousInvoiceSettlementsQuery(
    { plantation_id: plantationId, estate_id: estateMode ? estateId : undefined },
    { skip: !ready, refetchOnMountOrArgChange: true }
  );
  const [createSettlements, { isLoading: saving }] = useCreatePreviousInvoiceSettlementsMutation();
  const [voidSettlement, { isLoading: removing }] = useVoidPreviousInvoiceSettlementMutation();

  useEffect(() => {
    setEstateId('');
    setRows([emptyRow()]);
  }, [plantationId]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const creditNotes = data?.credit_notes || [];
  const settlements = data?.settlements || [];
  const asOf = data?.as_of || '2026-11-01';
  const today = todayYmd();

  const updateRow = (key, field, value) =>
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, [field]: value } : r)));
  const removeRow = (key) => setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.key !== key) : prev));

  const total = rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const scopeName = estateMode
    ? `${estates.find((e) => String(e.id) === String(estateId))?.estate || 'estate'} (${plantation?.plantation || ''})`
    : plantation?.plantation || '';

  const remainingOf = (cnId) => {
    const cn = creditNotes.find((c) => String(c.id) === String(cnId));
    return cn ? Number(cn.credit_remaining) || 0 : 0;
  };

  const save = async () => {
    const entries = rows
      .filter((r) => r.credit_note_id || r.amount || r.previous_invoice_no)
      .map((r) => ({
        credit_note_id: Number(r.credit_note_id),
        amount: Number(r.amount),
        previous_invoice_no: String(r.previous_invoice_no || '').trim(),
        settlement_date: r.settlement_date || today,
      }));
    if (!entries.length) {
      toast.error('Add at least one settlement');
      return;
    }
    const bad = entries.findIndex(
      (e) => !e.credit_note_id || !(e.amount > 0) || !e.previous_invoice_no || !e.settlement_date
    );
    if (bad >= 0) {
      toast.error(`Row ${bad + 1}: fill credit note, amount, invoice number and date`);
      return;
    }
    const used = new Map();
    for (const e of entries) {
      used.set(e.credit_note_id, (used.get(e.credit_note_id) || 0) + e.amount);
    }
    for (const [cnId, amount] of used.entries()) {
      const left = remainingOf(cnId);
      if (amount > left + 0.009) {
        const cn = creditNotes.find((c) => Number(c.id) === Number(cnId));
        toast.error(`${cn?.invoice_no || 'Credit note'} has only LKR ${formatMoney(left)} left`);
        return;
      }
    }
    if (data?.still_to_clear != null && total > Number(data.still_to_clear) + 0.009) {
      toast.error(`Only LKR ${formatMoney(data.still_to_clear)} is still left to clear`);
      return;
    }
    try {
      await createSettlements({
        plantation_id: Number(plantationId),
        estate_id: estateMode ? Number(estateId) : undefined,
        entries,
      }).unwrap();
      toast.success(`Settled with previous invoices for ${scopeName}`);
      setRows([emptyRow()]);
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Could not save the settlement');
    }
  };

  const removeSaved = async (row) => {
    if (!window.confirm(`Remove settlement of LKR ${formatMoney(row.amount)} against ${row.previous_invoice_no}?`)) {
      return;
    }
    try {
      await voidSettlement(row.id).unwrap();
      toast.success('Settlement removed');
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Could not remove the settlement');
    }
  };

  return createPortal(
    <div className="plantation-invoice-modal-overlay" role="presentation" onClick={onClose}>
      <div
        className="plantation-invoice-modal inv-flow-page inv-prev-cn inv-prev-settle"
        role="dialog"
        aria-modal="true"
        aria-labelledby="inv-prev-settle-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="plantation-invoice-modal-header">
          <div>
            <h3 id="inv-prev-settle-title" style={{ margin: 0 }}>
              Settle with previous invoices
            </h3>
            <small className="inv-prev-cn-sub">
              Uses the initial balance already saved on Corporate Customer: the plantation balance, or the estate
              balance when that plantation is invoiced per estate. Enter the previous invoice number by hand. The ledger
              shows this as Settled with previous invoices, with that invoice number.
            </small>
          </div>
          <button type="button" className="plantation-invoice-modal-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>

        <div className="plantation-invoice-modal-body">
          <div className={`inv-prev-cn-scope ${estateMode ? 'inv-prev-cn-scope--two' : ''}`}>
            <div className="inv-field">
              <label htmlFor="prev-settle-plantation">Plantation</label>
              <select
                id="prev-settle-plantation"
                value={plantationId}
                onChange={(e) => setPlantationId(e.target.value)}
              >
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
                <label htmlFor="prev-settle-estate">Estate (billed per estate)</label>
                <select
                  id="prev-settle-estate"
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
          ) : isFetching && !data ? (
            <div className="inv-prev-cn-empty">
              <Bars height={22} width={22} color="#1d4ed8" ariaLabel="loading" />
            </div>
          ) : error ? (
            <div className="inv-prev-cn-empty">{error?.data?.message || 'Could not load settlements.'}</div>
          ) : (
            <>
              <section className="inv-prev-cn-card">
                <div className="inv-prev-cn-card-head">
                  <h4>Initial balance</h4>
                  <span>{scopeName}</span>
                </div>
                {!data?.opening_balance_set ? (
                  <p className="inv-prev-cn-none">
                    {estateMode
                      ? 'Set the initial balance for this estate on Corporate Customer first.'
                      : 'Set the initial balance for this plantation on Corporate Customer first.'}
                  </p>
                ) : (
                  <table className="inv-prev-cn-table">
                    <thead>
                      <tr>
                        <th>Initial balance</th>
                        <th>Already settled</th>
                        <th>Still to clear</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>{formatMoney(data.opening_balance)}</td>
                        <td>{formatMoney(data.settled_total)}</td>
                        <td className="is-left">{formatMoney(data.still_to_clear)}</td>
                      </tr>
                    </tbody>
                  </table>
                )}
              </section>

              <section className="inv-prev-cn-card">
                <div className="inv-prev-cn-card-head">
                  <h4>Already settled</h4>
                  <span>{settlements.length}</span>
                </div>
                {settlements.length === 0 ? (
                  <p className="inv-prev-cn-none">No previous-invoice settlements yet.</p>
                ) : (
                  <table className="inv-prev-cn-table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Credit note</th>
                        <th>Invoice no</th>
                        <th>Amount</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {settlements.map((s) => (
                        <tr key={s.id}>
                          <td>{s.settlement_date}</td>
                          <td>
                            <span className="inv-prev-cn-pill">{s.credit_note_no}</span>
                          </td>
                          <td>{s.previous_invoice_no}</td>
                          <td>{formatMoney(s.amount)}</td>
                          <td>
                            <button
                              type="button"
                              className="inv-prev-cn-del"
                              onClick={() => void removeSaved(s)}
                              disabled={removing}
                              aria-label="Remove settlement"
                              title="Remove settlement"
                            >
                              <FiTrash2 />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>

              <section className="inv-prev-cn-card">
                <div className="inv-prev-cn-card-head">
                  <h4>New settlement</h4>
                  <span>Invoice number is entered by hand</span>
                </div>
                {creditNotes.length === 0 ? (
                  <p className="inv-prev-cn-none">No credit note on this account has a balance left.</p>
                ) : (
                  <>
                    <div className="inv-prev-cn-rows">
                      <div className="inv-prev-settle-row inv-prev-cn-row--head">
                        <span>Credit note</span>
                        <span>Amount (LKR)</span>
                        <span>Previous invoice no</span>
                        <span>Date</span>
                        <span />
                      </div>
                      {rows.map((r) => (
                        <div className="inv-prev-settle-row" key={r.key}>
                          <select
                            value={r.credit_note_id}
                            onChange={(e) => updateRow(r.key, 'credit_note_id', e.target.value)}
                            aria-label="Credit note"
                          >
                            <option value="">Select credit note…</option>
                            {creditNotes.map((cn) => (
                              <option key={cn.id} value={cn.id}>
                                {cn.invoice_no} · {monthLabel(cn.period_start)} · left {formatMoney(cn.credit_remaining)}
                              </option>
                            ))}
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
                              aria-label="Amount"
                            />
                          </div>
                          <input
                            className="inv-prev-settle-inv"
                            type="text"
                            value={r.previous_invoice_no}
                            onChange={(e) => updateRow(r.key, 'previous_invoice_no', e.target.value)}
                            placeholder="Invoice no"
                            maxLength={80}
                            aria-label="Previous invoice number"
                          />
                          <input
                            className="inv-prev-settle-date"
                            type="date"
                            min={asOf}
                            max={today}
                            value={r.settlement_date}
                            onChange={(e) => updateRow(r.key, 'settlement_date', e.target.value)}
                            aria-label="Settlement date"
                          />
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
                      ))}
                    </div>
                    <button
                      type="button"
                      className="inv-prev-cn-add"
                      onClick={() => setRows((prev) => [...prev, emptyRow()])}
                    >
                      <FiPlus /> Add another row
                    </button>
                  </>
                )}
              </section>
            </>
          )}
        </div>

        <footer className="plantation-invoice-modal-footer inv-prev-cn-footer">
          {ready && creditNotes.length ? (
            <div className="inv-prev-cn-total">
              <span>Total to settle</span>
              <strong>LKR {formatMoney(total)}</strong>
            </div>
          ) : (
            <span />
          )}
          <div className="inv-prev-cn-actions">
            <button
              type="button"
              className="plantation-invoice-btn plantation-invoice-btn-secondary"
              onClick={onClose}
              disabled={saving}
            >
              Close
            </button>
            <button
              type="button"
              className="plantation-invoice-btn plantation-invoice-btn-primary"
              onClick={() => void save()}
              disabled={!ready || saving || !creditNotes.length || !(Number(data?.still_to_clear) > 0)}
            >
              {saving ? 'Saving…' : 'Save settlement'}
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body
  );
}
