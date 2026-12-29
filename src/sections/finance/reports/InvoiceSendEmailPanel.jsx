import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import { Bars } from 'react-loader-spinner';
import { FiSend, FiRefreshCw } from 'react-icons/fi';
import {
  useLazyGetPlantationsListQuery,
} from '../../../api/services NodeJs/plantationDashboardApi';
import {
  useListPlantationInvoicesQuery,
  useLazyGetPlantationInvoiceByIdQuery,
  useGetPlantationInvoiceEmailRecipientsMutation,
  useSendPairedPlantationInvoiceEmailMutation,
} from '../../../api/services NodeJs/plantationInvoiceApi';
import useInvoiceAddressChoice from './useInvoiceAddressChoice';

const extractListData = (payload) => {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object') return [];
  if (Array.isArray(payload.data)) return payload.data;
  if (payload.data && Array.isArray(payload.data.data)) return payload.data.data;
  return [];
};

const monthValueWithOffset = (offset = 0) => {
  const t = new Date();
  t.setDate(1);
  t.setMonth(t.getMonth() + Number(offset || 0));
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`;
};

const monthParts = (ym) => {
  const [y, m] = String(ym || '').split('-').map(Number);
  return { year: y || null, month: m || null };
};

const TYPE_LABEL = {
  pre: 'Plan (pre)',
  post: 'Settlement',
  final: 'Settlement',
  credit_note: 'Credit note',
};

export default function InvoiceSendEmailPanel({ onInvoicePreview }) {
  const [triggerPlantationsList] = useLazyGetPlantationsListQuery();
  const [fetchRecipients] = useGetPlantationInvoiceEmailRecipientsMutation();
  const [loadInvoice] = useLazyGetPlantationInvoiceByIdQuery();
  const { chooseAddress, addressChoiceModal } = useInvoiceAddressChoice();
  // List rows lack supplier and tax details, so preview the full document.
  const openPreview = async (inv) => {
    try {
      const full = await chooseAddress((await loadInvoice(inv.id).unwrap()) || inv);
      if (full) onInvoicePreview?.(full);
    } catch {
      toast.error('Could not load document');
    }
  };
  const [sendPaired, { isLoading: sending }] = useSendPairedPlantationInvoiceEmailMutation();

  const [plantations, setPlantations] = useState([]);
  const [plantationId, setPlantationId] = useState('');
  const [planMonth, setPlanMonth] = useState(() => monthValueWithOffset(1));
  const [settleMonth, setSettleMonth] = useState(() => monthValueWithOffset(-1));
  const [planInvoiceId, setPlanInvoiceId] = useState('');
  const [settleInvoiceId, setSettleInvoiceId] = useState('');
  const [recipients, setRecipients] = useState(null);
  const [selectedContactIds, setSelectedContactIds] = useState([]);

  const planYm = monthParts(planMonth);
  const settleYm = monthParts(settleMonth);

  const { data: planInvoices = [], isFetching: planLoading, refetch: refetchPlan } =
    useListPlantationInvoicesQuery(
      {
        plantation_id: plantationId || undefined,
        invoice_type: 'pre',
        year: planYm.year,
        month: planYm.month,
        limit: 50,
      },
      { skip: !plantationId || !planYm.year }
    );

  const { data: settleInvoices = [], isFetching: settleLoading, refetch: refetchSettle } =
    useListPlantationInvoicesQuery(
      {
        plantation_id: plantationId || undefined,
        year: settleYm.year,
        month: settleYm.month,
        limit: 50,
      },
      { skip: !plantationId || !settleYm.year }
    );

  const settleOptions = useMemo(
    () =>
      (settleInvoices || []).filter((inv) =>
        ['post', 'final', 'credit_note'].includes(String(inv.invoice_type || ''))
      ),
    [settleInvoices]
  );

  useEffect(() => {
    (async () => {
      try {
        const result = await triggerPlantationsList(undefined, true);
        setPlantations(extractListData(result?.data));
      } catch {
        setPlantations([]);
      }
    })();
  }, [triggerPlantationsList]);

  useEffect(() => {
    if (!planInvoices?.length) {
      setPlanInvoiceId('');
      return;
    }
    const active = planInvoices.find((i) => Number(i.is_active) !== 0) || planInvoices[0];
    setPlanInvoiceId(String(active.id));
  }, [planInvoices]);

  useEffect(() => {
    if (!settleOptions.length) {
      setSettleInvoiceId('');
      return;
    }
    const active = settleOptions.find((i) => Number(i.is_active) !== 0) || settleOptions[0];
    setSettleInvoiceId(String(active.id));
  }, [settleOptions]);

  useEffect(() => {
    if (!plantationId) {
      setRecipients(null);
      setSelectedContactIds([]);
      return undefined;
    }
    let cancelled = false;
    (async () => {
      try {
        const data = await fetchRecipients({
          plantationId: Number(plantationId),
          estateIds: [],
        }).unwrap();
        if (cancelled) return;
        setRecipients(data || null);
        setSelectedContactIds(
          (data?.plantationContacts || []).filter((c) => c.billEnabled).map((c) => c.id)
        );
      } catch {
        if (!cancelled) {
          setRecipients(null);
          setSelectedContactIds([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [plantationId, fetchRecipients]);

  const planInv = (planInvoices || []).find((i) => String(i.id) === String(planInvoiceId));
  const settleInv = settleOptions.find((i) => String(i.id) === String(settleInvoiceId));

  const handleSend = async () => {
    if (!planInvoiceId && !settleInvoiceId) {
      toast.error('Select at least a plan invoice or a settlement / credit note');
      return;
    }
    if (!selectedContactIds.length) {
      toast.error('Select at least one plantation bill contact');
      return;
    }
    try {
      const result = await sendPaired({
        planInvoiceId: planInvoiceId ? Number(planInvoiceId) : null,
        settlementInvoiceId: settleInvoiceId ? Number(settleInvoiceId) : null,
        plantationContactIds: selectedContactIds,
      }).unwrap();
      if (result?.skipped) {
        toast.warn(result.warning || 'Email skipped');
      } else if (result?.failed > 0) {
        toast.warn(`Emailed ${result.sent || 0}; ${result.failed} failed`);
      } else {
        toast.success(`Emailed ${result?.sent || 0} recipient(s) with selected invoice PDF(s)`);
      }
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Failed to send');
    }
  };

  const loading = planLoading || settleLoading;

  return (
    <div className="invoice-send-email">
      <p className="invoice-workspace__guide">
        Send the plan (pre) invoice and prior-month settlement / credit note to plantation bill
        contacts in one email. Create both documents first on the other Invoice subtabs.
      </p>

      <div className="inv-panel inv-panel-pad invoice-send-email__filters">
        <div className="inv-toolbar-fields">
          <div className="inv-field" style={{ minWidth: 220 }}>
            <label htmlFor="inv-send-plantation">Plantation</label>
            <select
              id="inv-send-plantation"
              value={plantationId}
              onChange={(e) => setPlantationId(e.target.value)}
            >
              <option value="">Select plantation…</option>
              {plantations.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.plantation}
                </option>
              ))}
            </select>
          </div>
          <div className="inv-field">
            <label htmlFor="inv-send-plan-month">Plan month</label>
            <input
              id="inv-send-plan-month"
              type="month"
              value={planMonth}
              onChange={(e) => setPlanMonth(e.target.value)}
            />
          </div>
          <div className="inv-field">
            <label htmlFor="inv-send-settle-month">Settlement month</label>
            <input
              id="inv-send-settle-month"
              type="month"
              value={settleMonth}
              onChange={(e) => setSettleMonth(e.target.value)}
            />
          </div>
          <div className="inv-toolbar-actions" style={{ alignSelf: 'flex-end' }}>
            <button
              type="button"
              className="plantation-invoice-btn plantation-invoice-btn-secondary"
              onClick={() => {
                refetchPlan();
                refetchSettle();
              }}
              disabled={!plantationId || loading}
            >
              <FiRefreshCw aria-hidden /> Refresh
            </button>
          </div>
        </div>
      </div>

      {!plantationId ? (
        <p className="plantation-invoice-history-empty">Select a plantation to load invoices.</p>
      ) : loading && !planInvoices.length && !settleOptions.length ? (
        <div className="plantation-invoice-history-loading">
          <Bars height={40} width={40} color="#1d4ed8" ariaLabel="loading" />
        </div>
      ) : (
        <div className="invoice-send-email__grid">
          <div className="inv-panel inv-panel-pad">
            <h3 className="invoice-send-email__heading">Plan invoice (pre)</h3>
            {(planInvoices || []).length === 0 ? (
              <p className="inv-email-recipients__empty">No plan invoice for this month.</p>
            ) : (
              <ul className="invoice-send-email__doc-list">
                {(planInvoices || []).map((inv) => (
                  <li key={inv.id}>
                    <label>
                      <input
                        type="radio"
                        name="plan-inv"
                        checked={String(planInvoiceId) === String(inv.id)}
                        onChange={() => setPlanInvoiceId(String(inv.id))}
                      />
                      <span>
                        <strong>{inv.invoice_no}</strong>
                        <small>
                          {TYPE_LABEL[inv.invoice_type] || inv.invoice_type}
                          {Number(inv.is_active) === 0 ? ' · voided' : ''}
                        </small>
                      </span>
                    </label>
                    <button
                      type="button"
                      className="plantation-invoice-btn plantation-invoice-btn-link"
                      onClick={() => openPreview(inv)}
                    >
                      Preview
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <label className="invoice-send-email__skip">
              <input
                type="checkbox"
                checked={!planInvoiceId}
                onChange={(e) => {
                  if (e.target.checked) setPlanInvoiceId('');
                  else if (planInvoices[0]) setPlanInvoiceId(String(planInvoices[0].id));
                }}
              />
              <span>Skip plan invoice in this send</span>
            </label>
          </div>

          <div className="inv-panel inv-panel-pad">
            <h3 className="invoice-send-email__heading">Settlement / Credit note</h3>
            {settleOptions.length === 0 ? (
              <p className="inv-email-recipients__empty">
                No settlement or credit note for this month.
              </p>
            ) : (
              <ul className="invoice-send-email__doc-list">
                {settleOptions.map((inv) => (
                  <li key={inv.id}>
                    <label>
                      <input
                        type="radio"
                        name="settle-inv"
                        checked={String(settleInvoiceId) === String(inv.id)}
                        onChange={() => setSettleInvoiceId(String(inv.id))}
                      />
                      <span>
                        <strong>{inv.invoice_no}</strong>
                        <small>
                          {TYPE_LABEL[inv.invoice_type] || inv.invoice_type}
                          {Number(inv.is_active) === 0 ? ' · voided' : ''}
                        </small>
                      </span>
                    </label>
                    <button
                      type="button"
                      className="plantation-invoice-btn plantation-invoice-btn-link"
                      onClick={() => openPreview(inv)}
                    >
                      Preview
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <label className="invoice-send-email__skip">
              <input
                type="checkbox"
                checked={!settleInvoiceId}
                onChange={(e) => {
                  if (e.target.checked) setSettleInvoiceId('');
                  else if (settleOptions[0]) setSettleInvoiceId(String(settleOptions[0].id));
                }}
              />
              <span>Skip settlement / CN in this send</span>
            </label>
          </div>

          <div className="inv-panel inv-panel-pad invoice-send-email__recipients">
            <h3 className="invoice-send-email__heading">Plantation recipients</h3>
            {(recipients?.plantationContacts || []).length === 0 ? (
              <p className="inv-email-recipients__empty">No bill-enabled plantation contacts</p>
            ) : (
              <ul className="inv-email-recipients__ul">
                {(recipients.plantationContacts || []).map((c) => (
                  <li key={c.id}>
                    <label>
                      <input
                        type="checkbox"
                        checked={selectedContactIds.includes(c.id)}
                        onChange={(e) => {
                          setSelectedContactIds((prev) =>
                            e.target.checked
                              ? [...prev, c.id]
                              : prev.filter((id) => id !== c.id)
                          );
                        }}
                      />
                      <span>
                        {[c.fullName, c.position, c.email].filter(Boolean).join(' · ')}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            <p className="inv-email-recipients__hint">
              Will attach
              {planInv ? ` plan PDF (${planInv.invoice_no})` : ' no plan PDF'}
              {planInv && settleInv ? ' +' : ''}
              {settleInv
                ? ` settlement/CN PDF (${settleInv.invoice_no})`
                : planInv
                  ? ''
                  : ' — select at least one document'}
              .
            </p>
            <button
              type="button"
              className="plantation-invoice-btn plantation-invoice-btn-primary"
              disabled={sending || (!planInvoiceId && !settleInvoiceId) || !selectedContactIds.length}
              onClick={handleSend}
            >
              <FiSend aria-hidden /> {sending ? 'Sending…' : 'Send both to plantation'}
            </button>
          </div>
        </div>
      )}
      {addressChoiceModal}
    </div>
  );
}
