import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import { Bars } from 'react-loader-spinner';
import { FiCreditCard, FiEye, FiRefreshCw } from 'react-icons/fi';
import {
  useListPlantationInvoicesQuery,
  useLazyGetPlantationInvoiceByIdQuery,
} from '../../../api/services NodeJs/plantationInvoiceApi';
import { useLazyGetPlantationsListQuery } from '../../../api/services NodeJs/plantationDashboardApi';
import PlantationInvoicePrint from './PlantationInvoicePrint';
import { PaymentDrawer } from './PlantationInvoiceHistory';
import PlantationLedger from './PlantationLedger';
import '../../../styles/plantationInvoice.css';
import '../../../styles/invoiceFlows.css';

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

const MONTH_OPTIONS = [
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
  const current = new Date().getFullYear();
  const years = [];
  for (let y = current; y >= current - span; y -= 1) {
    years.push(y);
  }
  return years;
}

function InvoiceRows({
  rows,
  loadingOne,
  onView,
  onPay,
  emptyTitle,
  emptyHint,
  showPay = true,
}) {
  if (!rows.length) {
    return (
      <div className="inv-empty">
        <div className="inv-empty-icon" aria-hidden>
          <FiCreditCard />
        </div>
        <strong>{emptyTitle}</strong>
        <p>{emptyHint}</p>
      </div>
    );
  }

  return (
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
          {rows.map((row) => {
            const type = String(row.invoice_type || 'post');
            const status = String(row.status || 'unpaid');
            const typeLabel =
              type === 'pre' ? 'Pre' : type === 'credit_note' ? 'Credit' : 'Final';
            const payLabel = type === 'credit_note' ? 'Apply credit' : 'Pay';
            return (
              <tr key={row.id}>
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
                  <span className={`inv-badge inv-badge--${status}`}>{status}</span>
                </td>
                <td className="inv-cell-plantation" title={row.plantation_name || ''}>
                  {row.plantation_name || '-'}
                </td>
                <td>{formatDisplayDate(row.invoice_date)}</td>
                <td className="inv-cell-period">
                  {formatDisplayDate(row.period_start)}-{formatDisplayDate(row.period_end)}
                </td>
                <td className="num">{formatMoney(row.total)}</td>
                <td className="num">
                  {formatMoney(type === 'credit_note' ? row.credit_paid_to_invoice : row.amount_paid)}
                </td>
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
                      onClick={() => onView(row.id)}
                      title="View invoice"
                      aria-label="View invoice"
                    >
                      <FiEye />
                    </button>
                    {showPay ? (
                      <button
                        type="button"
                        className="inv-btn inv-btn--ghost inv-btn--icon"
                        disabled={loadingOne}
                        onClick={() => onPay(row)}
                        title={
                          type === 'credit_note'
                            ? 'Apply credit as plantation payment on invoices'
                            : 'Record payment received from the plantation'
                        }
                        aria-label={payLabel}
                      >
                        <FiCreditCard />
                      </button>
                    ) : null}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function PlantationInvoicePayments() {
  const [triggerPlantationsList] = useLazyGetPlantationsListQuery();
  const [plantations, setPlantations] = useState([]);
  const now = useMemo(() => new Date(), []);
  const [view, setView] = useState('pending'); // pending | paid | ledger
  const [yearFilter, setYearFilter] = useState(() => String(now.getFullYear()));
  const [monthFilter, setMonthFilter] = useState(() => String(now.getMonth() + 1));
  const [plantationFilter, setPlantationFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [search, setSearch] = useState('');
  const [paymentInvoice, setPaymentInvoice] = useState(null);
  const [previewInvoice, setPreviewInvoice] = useState(null);
  const [loadInvoice, { isLoading: loadingOne }] = useLazyGetPlantationInvoiceByIdQuery();

  const yearOptions = useMemo(() => buildYearOptions(8), []);

  const pendingQuery = useListPlantationInvoicesQuery(
    {
      status: 'pending',
      plantation_id: plantationFilter || undefined,
      invoice_type: typeFilter || undefined,
      limit: 500,
    },
    { skip: view !== 'pending' }
  );

  const paidQuery = useListPlantationInvoicesQuery(
    {
      status: 'paid',
      year: yearFilter || undefined,
      month: monthFilter || undefined,
      plantation_id: plantationFilter || undefined,
      invoice_type: typeFilter || undefined,
      limit: 200,
    },
    { skip: view !== 'paid' || !yearFilter }
  );

  const activeQuery = view === 'pending' ? pendingQuery : paidQuery;
  const invoices = activeQuery.data || [];
  const loading = activeQuery.isLoading || activeQuery.isFetching;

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
      const full = await loadInvoice(id).unwrap();
      setPreviewInvoice(full);
    } catch {
      toast.error('Could not load invoice');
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
          aria-selected={view === 'pending'}
          className={`inv-flow-tab${view === 'pending' ? ' inv-flow-tab--active' : ''}`}
          onClick={() => setView('pending')}
        >
          <span className="inv-flow-tab-meta">
            <span>Pending payments</span>
            <small>Unpaid / partial / credit — all periods</small>
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === 'paid'}
          className={`inv-flow-tab${view === 'paid' ? ' inv-flow-tab--active' : ''}`}
          onClick={() => setView('paid')}
        >
          <span className="inv-flow-tab-meta">
            <span>Paid history</span>
            <small>Monthly paid invoices</small>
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

      {view !== 'ledger' ? (
      <>
      <div className="inv-panel inv-panel-pad" style={{ marginBottom: 14 }}>
        <div className="inv-toolbar">
          <div className="inv-toolbar-fields">
            {view === 'paid' ? (
              <>
                <div className="inv-field inv-field--year">
                  <label htmlFor="inv-pay-year">Year</label>
                  <select
                    id="inv-pay-year"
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
                  <label htmlFor="inv-pay-month">Month</label>
                  <select
                    id="inv-pay-month"
                    value={monthFilter}
                    onChange={(e) => setMonthFilter(e.target.value)}
                  >
                    {MONTH_OPTIONS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            ) : null}
            <div className="inv-field inv-field--plantation">
              <label htmlFor="inv-pay-plantation">Plantation</label>
              <select
                id="inv-pay-plantation"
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
              <label htmlFor="inv-pay-type">Type</label>
              <select
                id="inv-pay-type"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
              >
                <option value="">All types</option>
                <option value="pre">Pre-invoice</option>
                <option value="post">Settlement</option>
                <option value="credit_note">Credit note</option>
              </select>
            </div>
            <div className="inv-field inv-field--search">
              <label htmlFor="inv-pay-search">Search</label>
              <input
                id="inv-pay-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Invoice no…"
                autoComplete="off"
              />
            </div>
          </div>
          <div className="inv-toolbar-actions">
            <button
              type="button"
              className="inv-btn inv-btn--secondary"
              onClick={() => activeQuery.refetch()}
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
      ) : (
        <InvoiceRows
          rows={filtered}
          loadingOne={loadingOne}
          onView={openInvoice}
          onPay={openPayments}
          showPay={view === 'pending'}
          emptyTitle={
            view === 'pending' ? 'No pending payments' : 'No paid invoices for this month'
          }
          emptyHint={
            view === 'pending'
              ? 'When invoices are unpaid or partial, they appear here across all months.'
              : 'Pick another year/month, or record payments on pending invoices.'
          }
        />
      )}
      </>
      ) : null}

      {paymentInvoice ? (
        <PaymentDrawer
          invoice={paymentInvoice}
          onClose={() => setPaymentInvoice(null)}
          onInvoiceUpdated={(inv) => {
            setPaymentInvoice(inv);
            pendingQuery.refetch();
            paidQuery.refetch();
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
    </div>
  );
}
