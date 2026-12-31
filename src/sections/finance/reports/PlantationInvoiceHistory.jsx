import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import { Bars } from 'react-loader-spinner';
import {
  FiCreditCard,
  FiEye,
  FiRefreshCw,
  FiPlus,
  FiArrowDownLeft,
  FiArrowUpRight,
  FiCheckCircle,
  FiPaperclip,
} from 'react-icons/fi';
import {
  useListPlantationInvoicesQuery,
  useLazyGetPlantationInvoiceByIdQuery,
  useVoidPlantationInvoiceMutation,
  useRestorePlantationInvoiceMutation,
  useListPlantationInvoicePaymentsQuery,
  useAddPlantationInvoicePaymentMutation,
  useVoidPlantationInvoicePaymentMutation,
  useGetPlantationInvoiceAvailableCreditsQuery,
  usePayPlantationInvoiceWithCreditsMutation,
} from '../../../api/services NodeJs/plantationInvoiceApi';
import { useLazyGetPlantationsListQuery } from '../../../api/services NodeJs/plantationDashboardApi';
import { useGetPaymentMethodsQuery } from '../../../api/services NodeJs/paymentMethodsApi';
import '../../../styles/plantationInvoice.css';
import '../../../styles/invoiceFlows.css';
import useInvoiceAddressChoice from './useInvoiceAddressChoice';

const formatMoney = (n) =>
  Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const formatDisplayDate = (d) => {
  if (!d) return '-';
  const text = String(d).trim();
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return `${match[2]}/${match[3]}/${match[1]}`;
  return text;
};

const extractListData = (payload) => {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object') return [];
  if (Array.isArray(payload.data)) return payload.data;
  if (payload.data && Array.isArray(payload.data.data)) return payload.data.data;
  return [];
};

const METHOD_LABELS = {
  bank_transfer: 'Bank transfer',
  cheque: 'Cheque',
  card: 'Card',
  cash: 'Cash',
  credit_note: 'Credit note',
};

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  reasonLabel = null,
  reasonDefault = '',
  reasonPlaceholder = '',
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}) {
  const [reason, setReason] = useState(reasonDefault);

  useEffect(() => {
    if (open) setReason(reasonDefault || '');
  }, [open, reasonDefault]);

  if (!open) return null;

  return (
    <div className="plantation-invoice-modal-overlay" role="presentation" onClick={onCancel}>
      <div
        className="plantation-invoice-modal inv-confirm-dialog"
        style={{ maxWidth: 440 }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="inv-confirm-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="plantation-invoice-modal-header">
          <h3 id="inv-confirm-title" style={{ margin: 0 }}>
            {title}
          </h3>
          <button
            type="button"
            className="plantation-invoice-modal-close"
            onClick={onCancel}
            aria-label="Close"
          >
            ×
          </button>
        </header>
        <div className="plantation-invoice-modal-body">
          <p className="inv-confirm-message">{message}</p>
          {reasonLabel != null ? (
            <div className="inv-field" style={{ marginTop: 14 }}>
              <label htmlFor="inv-confirm-reason">{reasonLabel}</label>
              <input
                id="inv-confirm-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={reasonPlaceholder}
                autoFocus
              />
            </div>
          ) : null}
        </div>
        <footer className="plantation-invoice-modal-footer">
          <button
            type="button"
            className="inv-btn inv-btn--secondary"
            onClick={onCancel}
            disabled={busy}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`inv-btn ${danger ? 'inv-btn--danger' : 'inv-btn--primary'}`}
            onClick={() => onConfirm(reasonLabel != null ? reason : undefined)}
            disabled={busy}
          >
            {busy ? 'Please wait…' : confirmLabel}
          </button>
        </footer>
      </div>
    </div>
  );
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Nov 2026" for a YYYY-MM-DD, optionally shifted by whole months. */
const monthLabelOf = (ymd, shift = 0) => {
  const m = String(ymd || '').match(/^(\d{4})-(\d{2})/);
  if (!m) return '';
  const d = new Date(Number(m[1]), Number(m[2]) - 1 + shift, 1);
  return `${MONTH_SHORT[d.getMonth()]} ${d.getFullYear()}`;
};

/** Pay an invoice with credit notes from month M-2 or earlier; amounts are chosen per credit note. */
function CreditNotePayPanel({ invoice, balanceDue, onPaid }) {
  const { data, isLoading, isFetching } = useGetPlantationInvoiceAvailableCreditsQuery(invoice.id, {
    skip: !invoice?.id,
    refetchOnMountOrArgChange: true,
  });
  const [payWithCredits, { isLoading: paying }] = usePayPlantationInvoiceWithCreditsMutation();
  const credits = useMemo(() => data?.credits || [], [data]);
  const [picked, setPicked] = useState({});
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');

  useEffect(() => {
    setPicked({});
  }, [invoice?.id, credits]);

  const selectedTotal = Object.values(picked).reduce((s, v) => s + (Number(v) || 0), 0);
  const leftToPay = Math.max(0, balanceDue - selectedTotal);

  const toggle = (cn) => {
    setPicked((prev) => {
      const next = { ...prev };
      if (next[cn.id] != null) {
        delete next[cn.id];
      } else {
        const used = Object.values(prev).reduce((s, v) => s + (Number(v) || 0), 0);
        const fill = Math.max(0, Math.min(Number(cn.credit_remaining) || 0, balanceDue - used));
        next[cn.id] = fill > 0 ? String(Math.round(fill * 100) / 100) : '';
      }
      return next;
    });
  };

  const submit = async (e) => {
    e.preventDefault();
    const allocations = Object.entries(picked)
      .map(([id, amount]) => ({ credit_note_id: Number(id), amount: Number(amount) }))
      .filter((a) => a.amount > 0);
    if (!allocations.length) {
      toast.error('Select a credit note and enter an amount');
      return;
    }
    for (const a of allocations) {
      const cn = credits.find((c) => Number(c.id) === a.credit_note_id);
      if (cn && a.amount > Number(cn.credit_remaining) + 0.009) {
        toast.error(`${cn.invoice_no} has only LKR ${formatMoney(cn.credit_remaining)} left`);
        return;
      }
    }
    if (selectedTotal > balanceDue + 0.009) {
      toast.error(`Total cannot exceed balance due (LKR ${formatMoney(balanceDue)})`);
      return;
    }
    try {
      const res = await payWithCredits({
        invoiceId: invoice.id,
        allocations,
        payment_date: paymentDate,
        payment_note: note || undefined,
      }).unwrap();
      toast.success(
        `Paid with ${(res?.applied || []).map((a) => `${a.credit_note_no} LKR ${formatMoney(a.amount)}`).join(', ')}`
      );
      setPicked({});
      setNote('');
      onPaid?.(res?.invoice);
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Could not pay with credit notes');
    }
  };

  if (isLoading || isFetching) {
    return (
      <div className="inv-loading" style={{ padding: '24px 0' }}>
        <Bars height={32} width={32} color="#1d4ed8" ariaLabel="loading" />
      </div>
    );
  }

  if (!credits.length) {
    return (
      <div className="inv-settle-history-empty">
        No credit notes available. Credit notes for {monthLabelOf(invoice.period_start, -2) || 'M-2'} or earlier
        with credit left can pay this invoice.
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="inv-settle-form">
      <ul className="inv-cn-pick">
        {credits.map((cn) => {
          const on = picked[cn.id] != null;
          return (
            <li key={cn.id} className={`inv-cn-pick-item ${on ? 'is-on' : ''}`}>
              <label className="inv-cn-pick-check">
                <input type="checkbox" checked={on} onChange={() => toggle(cn)} />
                <span>
                  <strong>{cn.invoice_no}</strong>
                  <small>
                    {monthLabelOf(cn.period_start)} · credit {formatMoney(cn.credit_amount)}
                    {Number(cn.credit_used) > 0.009 ? ` · used ${formatMoney(cn.credit_used)}` : ''}
                  </small>
                </span>
              </label>
              <div className="inv-cn-pick-left">
                <span>Left</span>
                <strong>{formatMoney(cn.credit_remaining)}</strong>
              </div>
              <input
                type="number"
                min="0.01"
                step="0.01"
                max={cn.credit_remaining}
                className="inv-cn-pick-amount"
                disabled={!on}
                value={on ? picked[cn.id] : ''}
                placeholder="Amount"
                aria-label={`Amount from ${cn.invoice_no}`}
                onChange={(e) => setPicked((prev) => ({ ...prev, [cn.id]: e.target.value }))}
              />
            </li>
          );
        })}
      </ul>
      <div className="inv-cn-pick-total">
        <span>
          Selected <strong>LKR {formatMoney(selectedTotal)}</strong>
        </span>
        <span>
          Balance after <strong>LKR {formatMoney(leftToPay)}</strong>
        </span>
      </div>
      <div className="inv-settle-form-row">
        <div className="inv-field">
          <label htmlFor="cn-pay-date">Date</label>
          <input
            id="cn-pay-date"
            type="date"
            value={paymentDate}
            onChange={(e) => setPaymentDate(e.target.value)}
            required
          />
        </div>
        <div className="inv-field">
          <label htmlFor="cn-pay-note">Note</label>
          <input id="cn-pay-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" />
        </div>
      </div>
      <button type="submit" className="inv-btn inv-settle-submit" disabled={paying || selectedTotal <= 0}>
        <FiPlus />
        {paying ? 'Saving…' : 'Pay with credit notes'}
      </button>
    </form>
  );
}

export function PaymentDrawer({ invoice, onClose, onInvoiceUpdated }) {
  const isCreditNote = String(invoice?.invoice_type) === 'credit_note';
  const creditAmount = Number(invoice?.credit_amount) || 0;
  const creditRemaining =
    invoice?.credit_remaining != null
      ? Number(invoice.credit_remaining)
      : Math.max(0, creditAmount - (Number(invoice?.amount_paid) || 0));
  const balanceDue = Number(invoice?.balance_due) || 0;
  const maxAmount = isCreditNote ? creditRemaining : balanceDue;

  const { data: payments = [], isLoading, refetch } = useListPlantationInvoicePaymentsQuery(invoice.id, {
    skip: !invoice?.id,
  });
  const [addPayment, { isLoading: saving }] = useAddPlantationInvoicePaymentMutation();
  const [voidPayment, { isLoading: voiding }] = useVoidPlantationInvoicePaymentMutation();
  const [payMode, setPayMode] = useState('receipt'); // receipt | credit

  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [method, setMethod] = useState('');
  // All methods (incl. inactive) for labelling old payments; only active ones are selectable.
  const { data: allMethods = [] } = useGetPaymentMethodsQuery({ include_inactive: true });
  const methodOptions = useMemo(
    () => allMethods.filter((m) => Number(m.activated) === 1),
    [allMethods]
  );
  const methodLabel = (code) =>
    allMethods.find((m) => m.code === code)?.label || METHOD_LABELS[code] || code || '-';
  useEffect(() => {
    if (!methodOptions.length) return;
    if (!methodOptions.some((m) => m.code === method)) setMethod(methodOptions[0].code);
  }, [methodOptions, method]);
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [receiptFile, setReceiptFile] = useState(null);
  const [voidPaymentId, setVoidPaymentId] = useState(null);

  useEffect(() => {
    if (maxAmount > 0.009) {
      setAmount(String(maxAmount));
    } else {
      setAmount('');
    }
  }, [invoice?.id, maxAmount]);

  const handleAdd = async (e) => {
    e.preventDefault();
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) {
      toast.error(isCreditNote ? 'Enter a valid refund amount' : 'Enter a valid payment amount');
      return;
    }
    if (maxAmount > 0 && num > maxAmount + 0.009) {
      toast.error(
        isCreditNote
          ? `Refund cannot exceed remaining credit (LKR ${formatMoney(maxAmount)})`
          : `Payment cannot exceed balance due (LKR ${formatMoney(maxAmount)})`
      );
      return;
    }
    try {
      const result = await addPayment({
        invoiceId: invoice.id,
        amount: num,
        payment_date: paymentDate,
        payment_method: method,
        payment_reference: reference,
        payment_note: note,
        payment_receipt: receiptFile || undefined,
      }).unwrap();
      toast.success(isCreditNote ? 'Refund recorded' : 'Payment recorded');
      setReference('');
      setNote('');
      setReceiptFile(null);
      if (result?.invoice) onInvoiceUpdated?.(result.invoice);
      refetch();
    } catch (err) {
      toast.error(
        err?.data?.message ||
          err?.message ||
          (isCreditNote ? 'Failed to record refund' : 'Failed to record payment')
      );
    }
  };

  const confirmVoidPayment = async () => {
    if (!voidPaymentId) return;
    try {
      const result = await voidPayment(voidPaymentId).unwrap();
      toast.success(isCreditNote ? 'Refund voided' : 'Payment voided');
      setVoidPaymentId(null);
      if (result?.invoice) onInvoiceUpdated?.(result.invoice);
      refetch();
    } catch (err) {
      toast.error(
        err?.data?.message ||
          err?.message ||
          (isCreditNote ? 'Failed to void refund' : 'Failed to void payment')
      );
    }
  };

  const status = String(invoice.status || 'unpaid');
  const settled = maxAmount <= 0.009;
  const typeLabel =
    isCreditNote ? 'Credit note' : String(invoice.invoice_type) === 'pre' ? 'Pre-invoice' : 'Final invoice';
  const DirectionIcon = isCreditNote ? FiArrowDownLeft : FiArrowUpRight;

  return (
    <div className="plantation-invoice-modal-overlay" role="presentation" onClick={onClose}>
      <div
        className={`plantation-invoice-modal inv-settle ${isCreditNote ? 'inv-settle--refund' : 'inv-settle--pay'}`}
        role="dialog"
        aria-modal="true"
        onClick={(ev) => ev.stopPropagation()}
      >
        <header className="inv-settle-header">
          <div className="inv-settle-header-main">
            <div className={`inv-settle-direction ${isCreditNote ? 'inv-settle-direction--out' : 'inv-settle-direction--in'}`}>
              <DirectionIcon aria-hidden />
              <div>
                <strong>{isCreditNote ? 'Credit counts as plantation payment' : 'Plantation pays us'}</strong>
                <span>
                  {isCreditNote
                    ? `Use it from an invoice's payment screen, ${monthLabelOf(invoice.period_start, 2) || 'M+2'} invoices onwards - no refunds`
                    : 'Record receipts or pay with credit notes until the balance is cleared'}
                </span>
              </div>
            </div>
            <div className="inv-settle-doc">
              <div className="inv-settle-doc-title">
                <h3>#{invoice.invoice_no}</h3>
                <span className={`inv-badge inv-badge--${isCreditNote ? 'credit' : String(invoice.invoice_type) === 'pre' ? 'pre' : 'post'}`}>
                  {typeLabel}
                </span>
                <span className={`inv-badge inv-badge--${status}`}>{status}</span>
              </div>
              <p>{invoice.plantation_name || 'Plantation'}</p>
            </div>
          </div>
          <button type="button" className="plantation-invoice-modal-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>

        <div className="inv-settle-body">
          <div className="inv-settle-hero">
            <div className="inv-settle-hero-label">
              {isCreditNote ? 'Credit remaining' : 'Balance due'}
            </div>
            <div className="inv-settle-hero-value">
              LKR {formatMoney(isCreditNote ? creditRemaining : balanceDue)}
            </div>
            <div className="inv-settle-kpis">
              <div>
                <span>{isCreditNote ? 'Work total' : 'Invoice total'}</span>
                <strong>{formatMoney(invoice.total)}</strong>
              </div>
              {isCreditNote ? (
                <>
                  {invoice.previous_credit_note ? null : (
                    <div>
                      <span>Prepaid</span>
                      <strong>{formatMoney(invoice.prepaid_applied)}</strong>
                    </div>
                  )}
                  <div>
                    <span>{invoice.previous_credit_note ? 'Previous credit (manual)' : 'Credit'}</span>
                    <strong>{formatMoney(creditAmount)}</strong>
                  </div>
                  <div>
                    <span>Applied as payment</span>
                    <strong>{formatMoney(invoice.credit_paid_to_invoice)}</strong>
                  </div>
                  {Number(invoice.amount_paid) > 0 ? (
                    <div>
                      <span>Refunded (old)</span>
                      <strong>{formatMoney(invoice.amount_paid)}</strong>
                    </div>
                  ) : null}
                </>
              ) : (
                <>
                  <div>
                    <span>Received</span>
                    <strong>{formatMoney(invoice.amount_paid)}</strong>
                  </div>
                  {Number(invoice.prepaid_applied) > 0 ? (
                    <div>
                      <span>Prepaid</span>
                      <strong>{formatMoney(invoice.prepaid_applied)}</strong>
                    </div>
                  ) : null}
                  {Number(invoice.prior_credit_applied) > 0 ? (
                    <div>
                      <span>M-2 credit</span>
                      <strong>{formatMoney(invoice.prior_credit_applied)}</strong>
                    </div>
                  ) : null}
                </>
              )}
            </div>
          </div>

          <div className="inv-settle-grid">
            <section className="inv-settle-panel">
              {isCreditNote ? (
                settled ? (
                  <div className="inv-settle-done">
                    <FiCheckCircle aria-hidden />
                    <div>
                      <strong>Credit fully used</strong>
                      <p>The whole credit is recorded as plantation payments on the invoices listed.</p>
                    </div>
                  </div>
                ) : (
                  <div className="inv-settle-panel-head">
                    <h4>LKR {formatMoney(creditRemaining)} credit available</h4>
                    <p>
                      Nothing is applied automatically. Open a {monthLabelOf(invoice.period_start, 2) || 'M+2'} (or
                      later) invoice of this {invoice.bill_to_name ? 'estate' : 'plantation'}, choose{' '}
                      <strong>Pay with credit note</strong>, select this credit note and enter the amount. Any part
                      not used stays here for the next invoices.
                    </p>
                  </div>
                )
              ) : settled ? (
                <div className="inv-settle-done">
                  <FiCheckCircle aria-hidden />
                  <div>
                    <strong>{isCreditNote ? 'Credit fully refunded' : 'Invoice fully paid'}</strong>
                    <p>
                      {isCreditNote
                        ? 'No further refunds are needed for this credit note.'
                        : 'No further payments are needed for this invoice.'}
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <div className="inv-settle-panel-head">
                    <h4>New payment</h4>
                    <p>Partial amounts are allowed. Max LKR {formatMoney(maxAmount)}.</p>
                  </div>
                  <div className="inv-pay-mode" role="tablist" aria-label="Payment type">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={payMode === 'receipt'}
                      className={payMode === 'receipt' ? 'is-active' : ''}
                      onClick={() => setPayMode('receipt')}
                    >
                      Money received
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={payMode === 'credit'}
                      className={payMode === 'credit' ? 'is-active' : ''}
                      onClick={() => setPayMode('credit')}
                    >
                      Pay with credit note
                    </button>
                  </div>
                  {payMode === 'credit' ? (
                    <CreditNotePayPanel
                      invoice={invoice}
                      balanceDue={balanceDue}
                      onPaid={(updated) => {
                        if (updated) onInvoiceUpdated?.(updated);
                        refetch();
                      }}
                    />
                  ) : (
                  <form onSubmit={handleAdd} className="inv-settle-form">
                    <div className="inv-field inv-settle-amount">
                      <label htmlFor="pay-amount">
                        {isCreditNote ? 'Refund amount (LKR)' : 'Amount received (LKR)'}
                      </label>
                      <input
                        id="pay-amount"
                        type="number"
                        min="0.01"
                        step="0.01"
                        max={maxAmount > 0 ? maxAmount : undefined}
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        required
                      />
                    </div>
                    <div className="inv-settle-form-row">
                      <div className="inv-field">
                        <label htmlFor="pay-date">Date</label>
                        <input
                          id="pay-date"
                          type="date"
                          value={paymentDate}
                          onChange={(e) => setPaymentDate(e.target.value)}
                          required
                        />
                      </div>
                      <div className="inv-field">
                        <label htmlFor="pay-method">Method</label>
                        <select id="pay-method" value={method} onChange={(e) => setMethod(e.target.value)}>
                          {methodOptions.map((m) => (
                            <option key={m.code} value={m.code}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="inv-field">
                      <label htmlFor="pay-ref">Reference</label>
                      <input
                        id="pay-ref"
                        value={reference}
                        onChange={(e) => setReference(e.target.value)}
                        placeholder="Cheque / transfer no."
                      />
                    </div>
                    <div className="inv-field">
                      <label htmlFor="pay-note">Note</label>
                      <input
                        id="pay-note"
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder="Optional"
                      />
                    </div>
                    <div className="inv-field">
                      <label htmlFor="pay-file">
                        <FiPaperclip aria-hidden style={{ marginRight: 4 }} />
                        Proof (image or PDF)
                      </label>
                      <input
                        id="pay-file"
                        className="inv-file-input"
                        type="file"
                        accept="image/*,application/pdf"
                        onChange={(e) => setReceiptFile(e.target.files?.[0] || null)}
                      />
                      {receiptFile ? (
                        <small className="inv-settle-file-name">{receiptFile.name}</small>
                      ) : null}
                    </div>
                    <button
                      type="submit"
                      className={`inv-btn inv-settle-submit ${isCreditNote ? 'inv-settle-submit--refund' : ''}`}
                      disabled={saving}
                    >
                      <FiPlus />
                      {saving
                        ? 'Saving…'
                        : isCreditNote
                          ? 'Save refund'
                          : 'Save payment'}
                    </button>
                  </form>
                  )}
                </>
              )}
            </section>

            <section className="inv-settle-panel inv-settle-panel--history">
              <div className="inv-settle-panel-head">
                <h4>{isCreditNote ? 'Applied to invoices' : 'Payment history'}</h4>
                <p>
                  {isCreditNote
                    ? invoice.credit_note_payments?.length
                      ? `${invoice.credit_note_payments.length} invoice${invoice.credit_note_payments.length === 1 ? '' : 's'}`
                      : 'Not applied yet'
                    : payments.length
                      ? `${payments.length} record${payments.length === 1 ? '' : 's'}`
                      : 'Nothing recorded yet'}
                </p>
              </div>
              {isCreditNote ? (
                !invoice.credit_note_payments?.length ? (
                  <div className="inv-settle-history-empty">
                    Invoices this credit is applied to will show here.
                  </div>
                ) : (
                  <ul className="inv-settle-history">
                    {invoice.credit_note_payments.map((a) => (
                      <li key={a.id} className="inv-settle-history-item">
                        <div className="inv-settle-history-main">
                          <strong>LKR {formatMoney(a.amount)}</strong>
                          <span>{formatDisplayDate(a.payment_date)}</span>
                        </div>
                        <div className="inv-settle-history-meta">
                          <span>Paid on #{a.target_invoice_no}</span>
                          <span>
                            {formatDisplayDate(a.period_start)}-{formatDisplayDate(a.period_end)}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )
              ) : isLoading ? (
                <div className="inv-loading" style={{ padding: '24px 0' }}>
                  <Bars height={32} width={32} color="#1d4ed8" ariaLabel="loading" />
                </div>
              ) : payments.length === 0 ? (
                <div className="inv-settle-history-empty">
                  {isCreditNote
                    ? 'Refunds you record will show here.'
                    : 'Payments you record will show here.'}
                </div>
              ) : (
                <ul className="inv-settle-history">
                  {payments.map((p) => (
                    <li key={p.id} className="inv-settle-history-item">
                      <div className="inv-settle-history-main">
                        <strong>LKR {formatMoney(p.amount)}</strong>
                        <span>{formatDisplayDate(p.payment_date)}</span>
                      </div>
                      <div className="inv-settle-history-meta">
                        <span>{methodLabel(p.payment_method)}</span>
                        {p.payment_reference ? <span>{p.payment_reference}</span> : null}
                        {p.payment_receipt_image_url ? (
                          <a href={p.payment_receipt_image_url} target="_blank" rel="noreferrer">
                            Proof
                          </a>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        className="inv-btn inv-btn--ghost inv-btn--danger-ghost inv-settle-void"
                        disabled={voiding}
                        onClick={() => setVoidPaymentId(p.id)}
                        title={p.source_credit_note_id ? 'Void - the credit goes back to the credit note' : 'Void'}
                      >
                        Void
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>

        <ConfirmDialog
          open={voidPaymentId != null}
          title={isCreditNote ? 'Void refund' : 'Void payment'}
          message={
            isCreditNote
              ? 'Void this refund? It stays in history but is excluded from totals.'
              : payments.find((p) => p.id === voidPaymentId)?.source_credit_note_id
                ? 'Void this credit note payment? The amount goes back to the credit note and can be used again.'
                : 'Void this payment receipt? It stays in history but is excluded from totals.'
          }
          confirmLabel={isCreditNote ? 'Void refund' : 'Void payment'}
          danger
          busy={voiding}
          onCancel={() => setVoidPaymentId(null)}
          onConfirm={() => void confirmVoidPayment()}
        />
      </div>
    </div>
  );
}

const MONTH_OPTIONS = [
  { value: '', label: 'All months' },
  { value: '1', label: 'January' },
  { value: '2', label: 'February' },
  { value: '3', label: 'March' },
  { value: '4', label: 'April' },
  { value: '5', label: 'May' },
  { value: '6', label: 'June' },
  { value: '7', label: 'July' },
  { value: '8', label: 'August' },
  { value: '9', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' },
];

function buildYearOptions(span = 6) {
  const now = new Date();
  const current = now.getFullYear();
  const years = [];
  // In December, pre-invoices are created for January of the next year.
  if (now.getMonth() === 11) years.push(current + 1);
  for (let y = current; y >= current - span; y -= 1) {
    years.push(y);
  }
  return years;
}

export default function PlantationInvoiceHistory({ onInvoicePreview }) {
  const [triggerPlantationsList] = useLazyGetPlantationsListQuery();
  const [plantations, setPlantations] = useState([]);
  const now = useMemo(() => new Date(), []);
  const [yearFilter, setYearFilter] = useState(() => String(now.getFullYear()));
  const [monthFilter, setMonthFilter] = useState(() => String(now.getMonth() + 1));
  const [plantationFilter, setPlantationFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showVoided, setShowVoided] = useState(false);
  const [search, setSearch] = useState('');
  const [voidTarget, setVoidTarget] = useState(null);
  const [restoreTarget, setRestoreTarget] = useState(null);
  const [loadInvoice, { isLoading: loadingOne }] = useLazyGetPlantationInvoiceByIdQuery();
  const { chooseAddress, addressChoiceModal } = useInvoiceAddressChoice();
  const [voidInvoice, { isLoading: voidingInvoice }] = useVoidPlantationInvoiceMutation();
  const [restoreInvoice, { isLoading: restoringInvoice }] = useRestorePlantationInvoiceMutation();

  const yearOptions = useMemo(() => buildYearOptions(8), []);

  const { data: invoices = [], isLoading, isFetching, refetch } = useListPlantationInvoicesQuery(
    {
      year: yearFilter || undefined,
      month: monthFilter || undefined,
      plantation_id: plantationFilter || undefined,
      invoice_type: typeFilter || undefined,
      status: statusFilter || undefined,
      include_voided: showVoided ? 1 : undefined,
      limit: 1000,
    },
    { skip: !yearFilter }
  );

  useEffect(() => {
    const load = async () => {
      try {
        const result = await triggerPlantationsList(undefined, true);
        setPlantations(extractListData(result?.data));
      } catch {
        setPlantations([]);
      }
    };
    load();
  }, [triggerPlantationsList]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return invoices;
    return invoices.filter((inv) => {
      const hay = [
        inv.invoice_no,
        inv.plantation_name,
        inv.organization_name,
        inv.period_start,
        inv.period_end,
        inv.invoice_type,
        inv.status,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [invoices, search]);

  const openInvoice = async (id) => {
    try {
      const full = await chooseAddress(await loadInvoice(id).unwrap());
      if (full) onInvoicePreview?.(full);
    } catch {
      toast.error('Could not load invoice');
    }
  };

  const voidBlockReason = (row) => {
    if (!row) return '';
    const type = String(row.invoice_type || '');
    if (type === 'credit_note') {
      if (Number(row.credit_paid_to_invoice) > 0.009) {
        return 'This credit note is already used as payment. Void that payment first.';
      }
      if (Number(row.amount_paid) > 0.009) {
        return 'This credit note has a refund recorded. Void that payment first.';
      }
      return '';
    }
    if (Number(row.amount_paid) > 0.009) {
      return 'This invoice has a payment recorded. Void that payment first.';
    }
    return '';
  };

  const openVoidInvoice = (row) => {
    const blocked = voidBlockReason(row);
    if (blocked) {
      toast.error(blocked);
      return;
    }
    setVoidTarget(row);
  };

  const openRestoreInvoice = (row) => {
    const blocked = row?.restore_block_reason;
    if (blocked) {
      toast.error(blocked);
      return;
    }
    setRestoreTarget(row);
  };

  const confirmRestoreInvoice = async () => {
    if (!restoreTarget) return;
    try {
      await restoreInvoice(restoreTarget.id).unwrap();
      toast.success(
        `${String(restoreTarget.invoice_type) === 'credit_note' ? 'Credit note' : 'Invoice'} #${restoreTarget.invoice_no} is live again`
      );
      setRestoreTarget(null);
      refetch();
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Failed to make this document live');
    }
  };

  const confirmVoidInvoice = async (reason) => {
    if (!voidTarget) return;
    const blocked = voidBlockReason(voidTarget);
    if (blocked) {
      toast.error(blocked);
      return;
    }
    try {
      await voidInvoice({
        id: voidTarget.id,
        reason: reason?.trim() || undefined,
      }).unwrap();
      toast.success(
        `${String(voidTarget.invoice_type) === 'credit_note' ? 'Credit note' : 'Invoice'} #${voidTarget.invoice_no} voided`
      );
      setVoidTarget(null);
      refetch();
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Failed to void invoice');
    }
  };

  const loading = isLoading || isFetching;

  return (
    <div className="inv-flow-page plantation-invoice-history">
      <div className="inv-panel inv-panel-pad" style={{ marginBottom: 14 }}>
        <div className="inv-toolbar">
          <div className="inv-toolbar-fields">
            <div className="inv-field inv-field--year">
              <label htmlFor="inv-history-year">Year</label>
              <select
                id="inv-history-year"
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
              >
                {yearOptions.map((y) => (
                  <option key={y} value={String(y)}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
            <div className="inv-field inv-field--month">
              <label htmlFor="inv-history-month">Month</label>
              <select
                id="inv-history-month"
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
              >
                {MONTH_OPTIONS.map((m) => (
                  <option key={m.value || 'all'} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="inv-field inv-field--plantation">
              <label htmlFor="inv-history-plantation">Plantation</label>
              <select
                id="inv-history-plantation"
                value={plantationFilter}
                onChange={(e) => setPlantationFilter(e.target.value)}
              >
                <option value="">All plantations</option>
                {plantations.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.plantation}
                  </option>
                ))}
              </select>
            </div>
            <div className="inv-field inv-field--type">
              <label htmlFor="inv-history-type">Type</label>
              <select
                id="inv-history-type"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
              >
                <option value="">All types</option>
                <option value="pre">Pre-invoice</option>
                <option value="post">Final invoice</option>
                <option value="credit_note">Credit note</option>
              </select>
            </div>
            <div className="inv-field inv-field--status">
              <label htmlFor="inv-history-status">Status</label>
              <select
                id="inv-history-status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">All statuses</option>
                <option value="unpaid">Unpaid</option>
                <option value="partial">Partial</option>
                <option value="paid">Paid</option>
                <option value="credit">Credit</option>
              </select>
            </div>
            <div className="inv-field inv-field--search">
              <label htmlFor="inv-history-search">Search</label>
              <input
                id="inv-history-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Invoice no…"
                autoComplete="off"
              />
            </div>
            <div className="inv-toggle-field">
              <span className="inv-toggle-label">Voided</span>
              <button
                type="button"
                role="switch"
                aria-checked={showVoided}
                aria-label="Show voided invoices"
                className={`inv-toggle${showVoided ? ' inv-toggle--on' : ''}`}
                onClick={() => setShowVoided((v) => !v)}
              >
                <span className="inv-toggle-thumb" />
              </button>
            </div>
          </div>
          <div className="inv-toolbar-actions">
            <button
              type="button"
              className="inv-btn inv-btn--secondary"
              onClick={() => refetch()}
              disabled={loading}
              title="Refresh"
            >
              <FiRefreshCw />
              Refresh
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="inv-loading">
          <Bars height={48} width={48} color="#1d4ed8" ariaLabel="loading" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="inv-empty">
          <div className="inv-empty-icon" aria-hidden>
            <FiCreditCard />
          </div>
          <strong>No invoices or credit notes for this period</strong>
          <p>
            Try another year or month, or create a pre-invoice, settlement invoice, or credit note
            first. Record payments under Invoice Payments.
          </p>
        </div>
      ) : (
        <div className="inv-table-wrap">
          <table className="inv-table">
            <thead>
              <tr>
                <th className="inv-col-invoice">Inv</th>
                <th className="inv-col-type">Type</th>
                <th className="inv-col-status">Status</th>
                <th className="inv-col-plantation">Plantation</th>
                <th className="inv-col-date">Date</th>
                <th className="inv-col-period">Period</th>
                <th className="num inv-col-money">Total</th>
                <th className="num inv-col-money">Paid</th>
                <th className="num inv-col-money">Balance</th>
                <th className="inv-col-actions" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((row) => {
                const type = String(row.invoice_type || 'post');
                const status = String(row.status || 'unpaid');
                const isVoided = Number(row.is_active) === 0;
                const blocked = voidBlockReason(row);
                const typeLabel =
                  type === 'pre' ? 'Pre' : type === 'credit_note' ? 'Credit' : 'Final';
                return (
                  <tr key={row.id} style={isVoided ? { opacity: 0.65 } : undefined}>
                    <td className="inv-cell-invoice" title={`#${row.invoice_no}`}>
                      #{row.invoice_no}
                    </td>
                    <td className="inv-cell-type">
                      <span
                        className={`inv-badge inv-badge--${
                          type === 'pre' ? 'pre' : type === 'credit_note' ? 'credit' : 'post'
                        }`}
                      >
                        {typeLabel}
                      </span>
                    </td>
                    <td>
                      {isVoided ? (
                        <span className="inv-badge inv-badge--voided">Void</span>
                      ) : (
                        <span className={`inv-badge inv-badge--${status}`}>{status}</span>
                      )}
                    </td>
                    <td className="inv-cell-plantation" title={row.plantation_name || ''}>
                      {row.plantation_name || '-'}
                    </td>
                    <td>{formatDisplayDate(row.invoice_date)}</td>
                    <td className="inv-cell-period">
                      {formatDisplayDate(row.period_start)}-{formatDisplayDate(row.period_end)}
                    </td>
                    <td className="num">{formatMoney(row.total)}</td>
                    <td className="num">{formatMoney(row.amount_paid)}</td>
                    <td className="num">
                      {type === 'credit_note' || Number(row.credit_amount) > 0
                        ? `CR ${formatMoney(
                            row.credit_remaining != null ? row.credit_remaining : row.credit_amount
                          )}`
                        : formatMoney(row.balance_due)}
                    </td>
                    <td>
                      <div className="inv-table-actions">
                        <button
                          type="button"
                          className="inv-btn inv-btn--ghost inv-btn--icon"
                          disabled={loadingOne}
                          onClick={() => openInvoice(row.id)}
                          title="View invoice"
                          aria-label="View invoice"
                        >
                          <FiEye />
                        </button>
                        {!isVoided ? (
                          <button
                            type="button"
                            className="inv-btn inv-btn--ghost inv-btn--danger-ghost"
                            disabled={voidingInvoice || Boolean(blocked)}
                            onClick={() => openVoidInvoice(row)}
                            title={
                              blocked ||
                              (type === 'credit_note'
                                ? 'Void so a corrected credit note can be created'
                                : 'Void so a corrected invoice can be created')
                            }
                          >
                            Void
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="inv-btn inv-btn--ghost"
                            disabled={restoringInvoice || row.can_restore === false}
                            onClick={() => openRestoreInvoice(row)}
                            title={
                              row.restore_block_reason ||
                              'Make this voided document live again. Blocked if an invoice or credit note was already created for these estates and period.'
                            }
                          >
                            Live
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={voidTarget != null}
        title={`Void ${
          String(voidTarget?.invoice_type) === 'pre'
            ? 'pre-invoice'
            : String(voidTarget?.invoice_type) === 'credit_note'
              ? 'credit note'
              : 'final invoice'
        }`}
        message={`Void #${voidTarget?.invoice_no}? It stays in history, but you can create a corrected ${
          String(voidTarget?.invoice_type) === 'credit_note' ? 'credit note' : 'invoice'
        } for the same estates and period.`}
        reasonLabel="Reason (optional)"
        reasonDefault="Corrected plan / estate selection"
        reasonPlaceholder="Why is this invoice being voided?"
        confirmLabel={
          String(voidTarget?.invoice_type) === 'credit_note' ? 'Void credit note' : 'Void invoice'
        }
        danger
        busy={voidingInvoice}
        onCancel={() => setVoidTarget(null)}
        onConfirm={(reason) => void confirmVoidInvoice(reason)}
      />
      <ConfirmDialog
        open={restoreTarget != null}
        title={`Make ${
          String(restoreTarget?.invoice_type) === 'credit_note' ? 'credit note' : 'invoice'
        } live`}
        message={`Make #${restoreTarget?.invoice_no} live again? This is allowed only when no invoice or credit note has been created for the same estates and period.`}
        confirmLabel="Make live"
        busy={restoringInvoice}
        onCancel={() => setRestoreTarget(null)}
        onConfirm={() => void confirmRestoreInvoice()}
      />
      {addressChoiceModal}
    </div>
  );
}
