import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import { Bars } from 'react-loader-spinner';
import { FiRefreshCw, FiRotateCcw } from 'react-icons/fi';
import {
  useListPlantationInvoiceEmailHistoryQuery,
  useRetryPlantationInvoiceEmailMutation,
} from '../../../api/services NodeJs/plantationInvoiceApi';
import { useLazyGetPlantationsListQuery } from '../../../api/services NodeJs/plantationDashboardApi';
import '../../../styles/plantationInvoice.css';
import '../../../styles/invoiceFlows.css';

const formatDateTime = (d) => {
  if (!d) return '-';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return String(d);
  return dt.toLocaleString('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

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

const TYPE_LABELS = {
  pre: 'Pre',
  post: 'Final',
  final: 'Final',
  credit_note: 'Credit note',
};

const STATUS_LABELS = {
  sent: 'Sent',
  failed: 'Failed',
  skipped: 'Skipped',
};

export default function PlantationInvoiceEmailHistory() {
  const [triggerPlantationsList] = useLazyGetPlantationsListQuery();
  const [plantations, setPlantations] = useState([]);
  const [plantationFilter, setPlantationFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [searchApplied, setSearchApplied] = useState('');
  const [retryingId, setRetryingId] = useState(null);

  const { data, isLoading, isFetching, refetch } = useListPlantationInvoiceEmailHistoryQuery({
    plantationId: plantationFilter || undefined,
    status: statusFilter || undefined,
    q: searchApplied || undefined,
    limit: 200,
  });

  const [retryEmail] = useRetryPlantationInvoiceEmailMutation();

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

  const rows = useMemo(() => {
    if (Array.isArray(data?.rows)) return data.rows;
    if (Array.isArray(data)) return data;
    return [];
  }, [data]);

  const total = Number(data?.total) || rows.length;

  const applySearch = (e) => {
    e?.preventDefault?.();
    setSearchApplied(search.trim());
  };

  const handleRetry = async (row) => {
    if (!row?.id) return;
    setRetryingId(row.id);
    try {
      const result = await retryEmail({ logId: row.id }).unwrap();
      toast.success(result?.message || `Resent to ${row.recipientEmail}`);
      refetch();
    } catch (err) {
      toast.error(
        err?.data?.message || err?.message || 'Retry failed — check Mail Settings SMTP'
      );
    } finally {
      setRetryingId(null);
    }
  };

  const loading = isLoading || isFetching;

  return (
    <div className="finance plantation-invoice-history plantation-invoice-email-history">
      <div className="plantation-invoice-history-toolbar">
        <form className="plantation-invoice-history-filters" onSubmit={applySearch}>
          <div>
            <label htmlFor="email-history-plantation">Plantation</label>
            <select
              id="email-history-plantation"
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
          <div>
            <label htmlFor="email-history-status">Status</label>
            <select
              id="email-history-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All</option>
              <option value="sent">Sent</option>
              <option value="failed">Failed</option>
              <option value="skipped">Skipped</option>
            </select>
          </div>
          <div>
            <label htmlFor="email-history-search">Search</label>
            <input
              id="email-history-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Invoice no, email, plantation…"
              autoComplete="off"
            />
          </div>
          <div className="plantation-invoice-email-history-search-actions">
            <label>&nbsp;</label>
            <button type="submit" className="plantation-invoice-btn plantation-invoice-btn-secondary">
              Search
            </button>
          </div>
        </form>
        <button
          type="button"
          className="plantation-invoice-btn plantation-invoice-btn-secondary"
          onClick={() => refetch()}
          disabled={loading}
          title="Refresh"
        >
          <FiRefreshCw aria-hidden /> Refresh
        </button>
      </div>

      <p className="plantation-invoice-email-history-hint">
        Create the invoice (and work summary for final / credit note) first, then send from the create
        dialog. Failed sends can be retried here — PDFs are rebuilt and resent to that recipient.
      </p>

      {loading && rows.length === 0 ? (
        <div className="plantation-invoice-history-loading">
          <Bars height={48} width={48} color="#1d4ed8" ariaLabel="loading" />
        </div>
      ) : rows.length === 0 ? (
        <p className="plantation-invoice-history-empty">No invoice emails logged yet.</p>
      ) : (
        <div className="finance-table-container">
          <table className="finance-report-table plantation-invoice-history-table">
            <thead>
              <tr>
                <th>Sent at</th>
                <th>Invoice</th>
                <th>Plantation</th>
                <th>Recipient</th>
                <th>Scope</th>
                <th>Attachments</th>
                <th>Status</th>
                <th>By</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const attachments = Array.isArray(row.attachments) ? row.attachments : [];
                const typeLabel = TYPE_LABELS[row.invoiceType] || row.invoiceType || '-';
                const canRetry = row.status === 'failed' || row.status === 'sent';
                const busy = retryingId === row.id;
                return (
                  <tr key={row.id} className={row.status === 'failed' ? 'inv-email-row--failed' : ''}>
                    <td>{formatDateTime(row.sentAt)}</td>
                    <td>
                      <div className="inv-email-invoice-cell">
                        <strong>{row.invoiceNo || `#${row.invoiceId}`}</strong>
                        <small>{typeLabel}</small>
                        {row.periodStart || row.periodEnd ? (
                          <small>
                            {formatDisplayDate(row.periodStart)} – {formatDisplayDate(row.periodEnd)}
                          </small>
                        ) : null}
                      </div>
                    </td>
                    <td>{row.plantationName || '-'}</td>
                    <td>
                      <div className="inv-email-recipient-cell">
                        <span>{row.recipientEmail}</span>
                        {row.estateName ? <small>{row.estateName}</small> : null}
                      </div>
                    </td>
                    <td className="inv-email-scope">{row.scope || '-'}</td>
                    <td>
                      {attachments.length === 0 ? (
                        '-'
                      ) : (
                        <ul className="inv-email-attach-list">
                          {attachments.map((a, i) => (
                            <li key={`${row.id}-a-${i}`}>{a.filename || a.kind || 'PDF'}</li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td>
                      <span className={`inv-email-status inv-email-status--${row.status}`}>
                        {STATUS_LABELS[row.status] || row.status}
                      </span>
                      {row.errorMessage ? (
                        <small className="inv-email-error" title={row.errorMessage}>
                          {row.errorMessage}
                        </small>
                      ) : null}
                    </td>
                    <td>{row.actionByName || '-'}</td>
                    <td className="work-summary-pdf-history-actions">
                      {canRetry ? (
                        <button
                          type="button"
                          className="plantation-invoice-btn plantation-invoice-btn-link"
                          disabled={busy || loading}
                          onClick={() => handleRetry(row)}
                          title={row.status === 'failed' ? 'Retry failed send' : 'Resend'}
                        >
                          <FiRotateCcw aria-hidden /> {busy ? 'Sending…' : row.status === 'failed' ? 'Retry' : 'Resend'}
                        </button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {total > rows.length ? (
            <p className="plantation-invoice-email-history-count">
              Showing {rows.length} of {total}
            </p>
          ) : (
            <p className="plantation-invoice-email-history-count">{total} record(s)</p>
          )}
        </div>
      )}
    </div>
  );
}
