import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import { Bars } from 'react-loader-spinner';
import { FiCalendar, FiCheckCircle, FiClock, FiCreditCard, FiDownload, FiEye, FiPlusCircle, FiRefreshCw } from 'react-icons/fi';
import {
  useListPlantationInvoicesQuery,
  useLazyGetPlantationInvoiceByIdQuery,
} from '../../../api/services NodeJs/plantationInvoiceApi';
import { useLazyGetPlantationsListQuery } from '../../../api/services NodeJs/plantationDashboardApi';
import PlantationInvoicePrint from './PlantationInvoicePrint';
import useInvoiceAddressChoice from './useInvoiceAddressChoice';
import { PaymentDrawer } from './PlantationInvoiceHistory';
import PlantationLedger from './PlantationLedger';
import PreviousCreditNotesModal from './PreviousCreditNotesModal';
import PreviousInvoiceSettlementsModal from './PreviousInvoiceSettlementsModal';
import { downloadPlantationInvoicePdf } from './plantationInvoicePdfExport';
import '../../../styles/plantationInvoice.css';
import '../../../styles/invoiceFlows.css';

const formatMoney = (n) =>
  Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const formatDisplayDate = (d) => {
  if (!d) return '-';
  const match = String(d).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[2]}/${match[3]}/${match[1]}` : String(d);
};

const extractListData = (payload) => {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object') return [];
  if (Array.isArray(payload.data)) return payload.data;
  if (payload.data && Array.isArray(payload.data.data)) return payload.data.data;
  return [];
};

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const MONTHS_SHORT = MONTHS.map((m) => m.slice(0, 3));
const TYPE_ORDER = { pre: 1, post: 2, credit_note: 3 };

const RANGE_OPTIONS = [
  { value: '6', label: 'Last 6 months' },
  { value: '12', label: 'Last 1 year' },
  { value: '24', label: 'Last 2 years' },
];

const monthKey = (year, month) => `${year}-${String(month).padStart(2, '0')}`;

/** YYYY-MM keys from (current month - (count - 1)) up to the current month, oldest first. */
function buildMonthKeys(count) {
  const now = new Date();
  const keys = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    keys.push(monthKey(d.getFullYear(), d.getMonth() + 1));
  }
  return keys;
}

const periodKeyOf = (inv) => String(inv.period_start || inv.invoice_date || '').slice(0, 7);

const isCredit = (inv) => String(inv.invoice_type) === 'credit_note';

/** What is still open on a document: balance due for invoices, unapplied credit for credit notes. */
const openAmount = (inv) =>
  isCredit(inv)
    ? Number(inv.credit_remaining != null ? inv.credit_remaining : inv.credit_amount) || 0
    : Number(inv.balance_due) || 0;

/** Settlement coverage from the pre-invoice is not a payment, so nothing received = unpaid. */
function displayStatus(inv) {
  const status = String(inv.status || 'unpaid');
  if (!isCredit(inv) && status === 'partial' && Number(inv.amount_paid || 0) <= 0.009) return 'unpaid';
  return status;
}

function statusLabel(inv) {
  const status = displayStatus(inv);
  if (isCredit(inv)) return status === 'paid' ? 'Applied' : 'Credit open';
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function DocRow({ inv, busy, onView, onPdf, onPay }) {
  const type = String(inv.invoice_type || 'post');
  const credit = isCredit(inv);
  const typeLabel = type === 'pre' ? 'Pre-invoice' : credit ? 'Credit note' : 'Settlement';
  const status = displayStatus(inv);
  const open = openAmount(inv);

  return (
    <div className={`inv-period-doc inv-period-doc--${credit ? 'credit' : type}`}>
      <div className="inv-period-doc__id">
        <span className={`inv-badge inv-badge--${type === 'pre' ? 'pre' : credit ? 'credit' : 'post'}`}>
          {typeLabel}
        </span>
        <strong>#{inv.invoice_no}</strong>
        <small>
          {inv.previous_credit_note ? 'Previous credit note (entered manually)' : `Issued ${formatDisplayDate(inv.invoice_date)}`}
        </small>
        {credit && Array.isArray(inv.credit_note_payments) && inv.credit_note_payments.length ? (
          <div className="inv-period-doc__chips">
            {inv.credit_note_payments.map((p) => (
              <span key={p.id} className="inv-period-chip" title={`Paid to #${p.target_invoice_no}`}>
                Paid to #{p.target_invoice_no} · {formatMoney(p.amount)}
              </span>
            ))}
          </div>
        ) : null}
      </div>
      <div className="inv-period-doc__figures">
        <div>
          <span>{credit ? 'Work total' : 'Total'}</span>
          <strong>{formatMoney(inv.total)}</strong>
        </div>
        {credit ? (
          <>
            <div>
              <span>Credit</span>
              <strong>{formatMoney(inv.credit_amount)}</strong>
            </div>
            <div>
              <span>Applied as payment</span>
              <strong>{formatMoney(inv.credit_paid_to_invoice)}</strong>
            </div>
          </>
        ) : (
          <>
            {type === 'post' && Number(inv.prepaid_applied) > 0.009 ? (
              <div title="Pre-invoice amount already billed; deducted from this settlement">
                <span>Less pre-invoice</span>
                <strong>{formatMoney(inv.prepaid_applied)}</strong>
              </div>
            ) : Number(inv.prior_credit_applied) > 0.009 ? (
              <div>
                <span>Less prior credit</span>
                <strong>{formatMoney(inv.prior_credit_applied)}</strong>
              </div>
            ) : (
              <div aria-hidden />
            )}
            <div>
              <span>Paid on this invoice</span>
              <strong>{formatMoney(inv.amount_paid)}</strong>
            </div>
          </>
        )}
        <div className="inv-period-doc__open">
          <span>{credit ? 'Credit left' : 'Balance'}</span>
          <strong className={open > 0.009 ? 'is-open' : 'is-clear'}>
            {credit && open > 0.009 ? 'CR ' : ''}
            {formatMoney(open)}
          </strong>
        </div>
      </div>
      <div className="inv-period-doc__actions">
        <span className={`inv-badge inv-badge--${credit && status === 'paid' ? 'paid' : status}`}>
          {statusLabel(inv)}
        </span>
        {inv.previous_credit_note ? null : (
          <>
            <button
              type="button"
              className="inv-btn inv-btn--ghost inv-btn--icon"
              disabled={busy}
              onClick={() => onView(inv.id)}
              title="View document"
              aria-label="View document"
            >
              <FiEye />
            </button>
            <button
              type="button"
              className="inv-btn inv-btn--ghost inv-btn--icon"
              disabled={busy}
              onClick={() => onPdf(inv.id)}
              title="Download PDF"
              aria-label="Download PDF"
            >
              <FiDownload />
            </button>
          </>
        )}
        {open > 0.009 ? (
          <button
            type="button"
            className="inv-btn inv-btn--ghost inv-btn--icon"
            disabled={busy}
            onClick={() => onPay(inv)}
            title={credit ? 'Credit available - see where it can be used' : 'Record payment or pay with credit note'}
            aria-label={credit ? 'Credit usage' : 'Record payment'}
          >
            <FiCreditCard />
          </button>
        ) : (
          <button
            type="button"
            className="inv-btn inv-btn--ghost inv-btn--icon"
            disabled={busy}
            onClick={() => onPay(inv)}
            title="View payment records"
            aria-label="View payment records"
          >
            <FiClock />
          </button>
        )}
      </div>
    </div>
  );
}

export default function PlantationInvoicePayments() {
  const [triggerPlantationsList] = useLazyGetPlantationsListQuery();
  const [plantations, setPlantations] = useState([]);
  const [view, setView] = useState('periods'); // periods | ledger
  const [rangeMonths, setRangeMonths] = useState('6');
  const [periodKey, setPeriodKey] = useState('');
  const [plantationFilter, setPlantationFilter] = useState('');
  const [outstandingOnly, setOutstandingOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [paymentInvoice, setPaymentInvoice] = useState(null);
  const [previewInvoice, setPreviewInvoice] = useState(null);
  const [showPreviousCn, setShowPreviousCn] = useState(false);
  const [showPrevSettle, setShowPrevSettle] = useState(false);
  const [loadInvoice, { isLoading: loadingOne }] = useLazyGetPlantationInvoiceByIdQuery();
  const { chooseAddress, addressChoiceModal } = useInvoiceAddressChoice();

  const listQuery = useListPlantationInvoicesQuery(
    { months: rangeMonths, plantation_id: plantationFilter || undefined, limit: 3000 },
    { skip: view !== 'periods' }
  );
  const invoices = useMemo(() => listQuery.data || [], [listQuery.data]);
  const loading = listQuery.isLoading || listQuery.isFetching;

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

  /** Month chips for the selected window: document count and what is still open. */
  const periods = useMemo(() => {
    const map = new Map();
    const addKey = (key) => {
      if (map.has(key)) return map.get(key);
      const [y, m] = key.split('-').map(Number);
      const entry = { key, year: y, month: m, count: 0, outstanding: 0, credit: 0 };
      map.set(key, entry);
      return entry;
    };
    buildMonthKeys(Number(rangeMonths)).forEach(addKey);
    invoices.forEach((inv) => {
      const key = periodKeyOf(inv);
      if (!/^\d{4}-\d{2}$/.test(key)) return;
      const p = addKey(key);
      p.count += 1;
      if (isCredit(inv)) p.credit += openAmount(inv);
      else p.outstanding += openAmount(inv);
    });
    return [...map.values()].sort((a, b) => a.key.localeCompare(b.key));
  }, [invoices, rangeMonths]);

  // Default to the latest month that has documents.
  const [autoPickedFor, setAutoPickedFor] = useState('');
  useEffect(() => {
    if (loading || !listQuery.isSuccess) return;
    const scope = `${rangeMonths}|${plantationFilter}`;
    if (autoPickedFor === scope) return;
    setAutoPickedFor(scope);
    const current = periods.find((p) => p.key === periodKey);
    if (current && current.count) return;
    const withDocs = periods.filter((p) => p.count > 0);
    const fallback = periods.find((p) => p.key === buildMonthKeys(1)[0]) || periods[periods.length - 1];
    setPeriodKey((withDocs[withDocs.length - 1] || fallback).key);
  }, [loading, listQuery.isSuccess, periods, periodKey, rangeMonths, plantationFilter, autoPickedFor]);

  const periodDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (periodKeyOf(inv) !== periodKey) return false;
      if (outstandingOnly && openAmount(inv) <= 0.009) return false;
      if (!q) return true;
      return [inv.invoice_no, inv.plantation_name, inv.invoice_type, inv.status]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [invoices, periodKey, outstandingOnly, search]);

  const groups = useMemo(() => {
    const map = new Map();
    periodDocs.forEach((inv) => {
      // Estate-based plantations (plantation_invoicing = 0): one card per estate.
      const estateMode = Number(inv.plantation_invoicing) === 0;
      const estateIds = Array.isArray(inv.estate_ids) ? [...inv.estate_ids].map(Number).sort((a, b) => a - b) : [];
      const k = estateMode ? `${inv.plantation_id}-e${estateIds.join('-')}` : String(inv.plantation_id);
      if (!map.has(k)) {
        const estateLabel = (inv.bill_to_name || (inv.estate_names || []).join(', ')).trim();
        map.set(k, {
          id: k,
          name: estateMode && estateLabel ? estateLabel : inv.plantation_name || `#${inv.plantation_id}`,
          subName: estateMode ? inv.plantation_name || '' : '',
          docs: [],
        });
      }
      map.get(k).docs.push(inv);
    });
    const list = [...map.values()];
    list.forEach((g) => {
      g.docs.sort(
        (a, b) =>
          (TYPE_ORDER[a.invoice_type] || 9) - (TYPE_ORDER[b.invoice_type] || 9) ||
          String(a.invoice_date).localeCompare(String(b.invoice_date))
      );
      g.outstanding = g.docs.filter((d) => !isCredit(d)).reduce((s, d) => s + openAmount(d), 0);
      g.credit = g.docs.filter(isCredit).reduce((s, d) => s + openAmount(d), 0);
    });
    return list.sort(
      (a, b) =>
        (a.subName || a.name).localeCompare(b.subName || b.name) || a.name.localeCompare(b.name)
    );
  }, [periodDocs]);

  const summary = useMemo(() => {
    const invoicesOnly = periodDocs.filter((d) => !isCredit(d));
    const credits = periodDocs.filter(isCredit);
    return {
      invoiced: invoicesOnly.reduce((s, d) => s + (Number(d.total) || 0), 0),
      paid: invoicesOnly.reduce((s, d) => s + (Number(d.amount_paid) || 0), 0),
      credit: credits.reduce((s, d) => s + (Number(d.credit_amount) || 0), 0),
      outstanding: invoicesOnly.reduce((s, d) => s + openAmount(d), 0),
    };
  }, [periodDocs]);

  const currentPeriod = periods.find((p) => p.key === periodKey);
  const periodRange = useMemo(() => {
    const doc = invoices.find((inv) => periodKeyOf(inv) === periodKey && inv.period_start);
    return doc ? `${formatDisplayDate(doc.period_start)} – ${formatDisplayDate(doc.period_end)}` : '';
  }, [invoices, periodKey]);

  const openInvoice = async (id) => {
    try {
      const full = await chooseAddress(await loadInvoice(id).unwrap());
      if (full) setPreviewInvoice(full);
    } catch {
      toast.error('Could not load document');
    }
  };

  const downloadPdf = async (id) => {
    try {
      const full = await chooseAddress(await loadInvoice(id).unwrap());
      if (full) downloadPlantationInvoicePdf(full);
    } catch {
      toast.error('Could not create PDF');
    }
  };

  const openPayments = async (row) => {
    try {
      const full = await loadInvoice(row.id).unwrap();
      setPaymentInvoice(full || row);
    } catch {
      setPaymentInvoice(row);
    }
  };

  return (
    <div className="inv-flow-page plantation-invoice-history">
      <div className="inv-flow-tabs" role="tablist" aria-label="Invoice payments">
        <button
          type="button"
          role="tab"
          aria-selected={view === 'periods'}
          className={`inv-flow-tab${view === 'periods' ? ' inv-flow-tab--active' : ''}`}
          onClick={() => setView('periods')}
        >
          <span className="inv-flow-tab-meta">
            <span>Invoices by period</span>
            <small>Pre-invoices, settlements and credit notes per month</small>
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === 'ledger'}
          className={`inv-flow-tab${view === 'ledger' ? ' inv-flow-tab--active' : ''}`}
          onClick={() => setView('ledger')}
        >
          <span className="inv-flow-tab-meta">
            <span>Ledger balances</span>
            <small>Plantation statement from A/C 1030</small>
          </span>
        </button>
      </div>

      {view === 'ledger' ? <PlantationLedger plantations={plantations} /> : null}

      {view === 'periods' ? (
        <>
          <div className="inv-panel inv-panel-pad inv-period-toolbar">
            <div className="inv-toolbar">
              <div className="inv-toolbar-fields">
                <div className="inv-field inv-field--month">
                  <label htmlFor="inv-period-range">Show</label>
                  <select id="inv-period-range" value={rangeMonths} onChange={(e) => setRangeMonths(e.target.value)}>
                    {RANGE_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="inv-field inv-field--plantation">
                  <label htmlFor="inv-period-plantation">Plantation</label>
                  <select
                    id="inv-period-plantation"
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
                <div className="inv-field inv-field--search">
                  <label htmlFor="inv-period-search">Search</label>
                  <input
                    id="inv-period-search"
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Invoice / CN no…"
                    autoComplete="off"
                  />
                </div>
                <label className="inv-period-toggle">
                  <input
                    type="checkbox"
                    checked={outstandingOnly}
                    onChange={(e) => setOutstandingOnly(e.target.checked)}
                  />
                  Outstanding only
                </label>
              </div>
              <div className="inv-toolbar-actions">
                <button
                  type="button"
                  className="inv-btn inv-btn--ghost"
                  onClick={() => setShowPreviousCn(true)}
                  title="Temporary: enter credit notes issued before the system (CN1 - CN46)"
                >
                  <FiPlusCircle />
                  Add previous credit notes
                </button>
                <button
                  type="button"
                  className="inv-btn inv-btn--ghost"
                  onClick={() => setShowPrevSettle(true)}
                  title="Temporary: settle leftover credit note balance with previous invoices"
                >
                  <FiCheckCircle />
                  Settle with previous invoices
                </button>
                <button
                  type="button"
                  className="inv-btn inv-btn--secondary"
                  onClick={() => listQuery.refetch()}
                  disabled={loading}
                >
                  <FiRefreshCw />
                  Refresh
                </button>
              </div>
            </div>

            <div className="inv-period-months" role="tablist" aria-label="Billing period">
              {periods.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  role="tab"
                  aria-selected={p.key === periodKey}
                  className={`inv-period-month${p.key === periodKey ? ' is-active' : ''}${
                    p.count ? '' : ' is-empty'
                  }`}
                  onClick={() => setPeriodKey(p.key)}
                >
                  <strong>
                    {MONTHS_SHORT[p.month - 1]} <em>{String(p.year).slice(2)}</em>
                  </strong>
                  <small>{p.count ? `${p.count} doc${p.count === 1 ? '' : 's'}` : '—'}</small>
                  {p.outstanding > 0.009 ? <i className="inv-period-month__dot" title="Balance outstanding" /> : null}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="inv-loading">
              <Bars height={48} width={48} color="#1d4ed8" ariaLabel="loading" />
            </div>
          ) : (
            <div className="inv-period-body">
              <div className="inv-period-summary">
                <div className="inv-period-summary__title">
                  <FiCalendar aria-hidden />
                  <div>
                    <strong>
                      {currentPeriod ? `${MONTHS[currentPeriod.month - 1]} ${currentPeriod.year}` : 'Period'}
                    </strong>
                    <small>{periodRange ? `Period ${periodRange}` : 'Billing period'}</small>
                  </div>
                </div>
                <div>
                  <span>Invoiced</span>
                  <strong>{formatMoney(summary.invoiced)}</strong>
                </div>
                <div>
                  <span>Paid (incl. credit notes)</span>
                  <strong>{formatMoney(summary.paid)}</strong>
                </div>
                <div>
                  <span>Credit notes</span>
                  <strong>{formatMoney(summary.credit)}</strong>
                </div>
                <div className="inv-period-summary__due">
                  <span>Outstanding</span>
                  <strong>{formatMoney(summary.outstanding)}</strong>
                </div>
              </div>

              {groups.length === 0 ? (
                <div className="inv-empty">
                  <div className="inv-empty-icon" aria-hidden>
                    <FiCreditCard />
                  </div>
                  <strong>{outstandingOnly ? 'Nothing outstanding for this period' : 'No documents for this period'}</strong>
                  <p>Pick another month or year above.</p>
                </div>
              ) : (
                <div className="inv-period-groups">
                  {groups.map((g) => (
                    <section key={g.id} className="inv-period-group">
                      <header className="inv-period-group__head">
                        <h4>
                          {g.name}
                          {g.subName ? <small className="inv-period-group__sub">{g.subName} · estate invoicing</small> : null}
                        </h4>
                        <div className="inv-period-group__totals">
                          {g.credit > 0.009 ? <span className="is-credit">Credit left {formatMoney(g.credit)}</span> : null}
                          {g.outstanding > 0.009 ? (
                            g.docs
                              .filter((d) => !isCredit(d) && openAmount(d) > 0.009)
                              .map((d) => (
                                <span key={d.id} className="is-open" title={`Balance on #${d.invoice_no}`}>
                                  {d.invoice_type === 'pre' ? 'Pre' : 'Settlement'} #{d.invoice_no}:{' '}
                                  {formatMoney(openAmount(d))}
                                </span>
                              ))
                          ) : (
                            <span className="is-clear">Settled</span>
                          )}
                        </div>
                      </header>
                      <div className="inv-period-group__docs">
                        {g.docs.map((inv) => (
                          <DocRow
                            key={inv.id}
                            inv={inv}
                            busy={loadingOne}
                            onView={openInvoice}
                            onPdf={downloadPdf}
                            onPay={openPayments}
                          />
                        ))}
                      </div>
                    </section>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      ) : null}

      {paymentInvoice ? (
        <PaymentDrawer
          invoice={paymentInvoice}
          onClose={() => setPaymentInvoice(null)}
          onInvoiceUpdated={(inv) => {
            setPaymentInvoice(inv);
            listQuery.refetch();
          }}
        />
      ) : null}

      {showPreviousCn ? (
        <PreviousCreditNotesModal
          plantations={plantations}
          initialPlantationId={plantationFilter}
          onClose={() => {
            setShowPreviousCn(false);
            listQuery.refetch();
          }}
        />
      ) : null}

      {showPrevSettle ? (
        <PreviousInvoiceSettlementsModal
          plantations={plantations}
          initialPlantationId={plantationFilter}
          onClose={() => {
            setShowPrevSettle(false);
            listQuery.refetch();
          }}
        />
      ) : null}

      {previewInvoice ? (
        <PlantationInvoicePrint
          invoice={previewInvoice}
          variant="preview"
          onClose={() => setPreviewInvoice(null)}
        />
      ) : null}
      {addressChoiceModal}
    </div>
  );
}
