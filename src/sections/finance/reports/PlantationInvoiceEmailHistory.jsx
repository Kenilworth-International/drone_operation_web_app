import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import { Bars } from 'react-loader-spinner';
import { FiEye, FiRefreshCw, FiRotateCcw, FiX } from 'react-icons/fi';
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

const attachLabel = (a) => a?.filename || a?.kind || 'PDF';

/** Map raw SMTP/OpenSSL dumps to short table copy (old logs still readable). */
const formatEmailErrorDisplay = (raw) => {
  const text = String(raw || '').trim();
  if (!text) return { short: '', full: '' };
  const lower = text.toLowerCase();
  if (
    lower.includes('wrong version number') ||
    lower.includes('0a00010b') ||
    lower.includes('ssl routines') ||
    (lower.includes('tls') && lower.includes('handshake'))
  ) {
    return {
      short: 'TLS/SSL handshake failed — check SMTP port & Secure in ICT Mail Settings',
      full: text,
    };
  }
  if (lower.includes('authentication failed') || lower.includes('eauth') || lower.includes('535')) {
    return {
      short: 'SMTP authentication failed — check mailbox user/password',
      full: text,
    };
  }
  if (
    lower.includes('econnrefused') ||
    lower.includes('enotfound') ||
    lower.includes('cannot reach smtp')
  ) {
    return {
      short: 'Cannot reach SMTP host — check host/port/firewall',
      full: text,
    };
  }
  if (lower.includes('etimedout') || lower.includes('timeout')) {
    return {
      short: 'SMTP connection timed out',
      full: text,
    };
  }
  // Already-friendly backend messages often use " — " between title and hint.
  const short = text.length > 120 ? `${text.slice(0, 117)}…` : text;
  return { short, full: text };
};

const TYPE_LABELS = {
  pre: 'Plan',
  post: 'Settlement',
  final: 'Settlement',
  credit_note: 'Credit note',
  work_summary: 'Work summary',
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
  const [attachPopup, setAttachPopup] = useState(null);
  const [detailRow, setDetailRow] = useState(null);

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
        System mail history (not Outlook Sent). Open <strong>View</strong> for subject, body, and
        files. Failed sends can be retried — PDFs are rebuilt and resent to that recipient.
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
                <th>Subject</th>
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
                const extraCount = Math.max(0, attachments.length - 1);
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
                    <td className="inv-email-subject-cell" title={row.subject || ''}>
                      {row.subject || (
                        <span className="inv-email-subject-missing">
                          {row.templateCode || '—'}
                        </span>
                      )}
                    </td>
                    <td>
                      {attachments.length === 0 ? (
                        '-'
                      ) : (
                        <div className="inv-email-attach-cell">
                          <span className="inv-email-attach-one" title={attachLabel(attachments[0])}>
                            {attachLabel(attachments[0])}
                          </span>
                          {extraCount > 0 ? (
                            <button
                              type="button"
                              className="inv-email-attach-more"
                              onClick={() =>
                                setAttachPopup({
                                  invoiceNo: row.invoiceNo || `#${row.invoiceId}`,
                                  recipient: row.recipientEmail,
                                  estateName: row.estateName,
                                  attachments,
                                })
                              }
                            >
                              +{extraCount} more · view
                            </button>
                          ) : null}
                        </div>
                      )}
                    </td>
                    <td className="inv-email-status-cell">
                      <span className={`inv-email-status inv-email-status--${row.status}`}>
                        {STATUS_LABELS[row.status] || row.status}
                      </span>
                      {row.errorMessage ? (
                        (() => {
                          const err = formatEmailErrorDisplay(row.errorMessage);
                          return (
                            <small className="inv-email-error" title={err.full}>
                              {err.short}
                            </small>
                          );
                        })()
                      ) : null}
                    </td>
                    <td>{row.actionByName || '-'}</td>
                    <td className="work-summary-pdf-history-actions inv-email-row-actions">
                      <button
                        type="button"
                        className="plantation-invoice-btn plantation-invoice-btn-link"
                        onClick={() => setDetailRow(row)}
                        title="View subject, body, and files"
                      >
                        <FiEye aria-hidden /> View
                      </button>
                      {canRetry ? (
                        <button
                          type="button"
                          className="plantation-invoice-btn plantation-invoice-btn-link"
                          disabled={busy || loading}
                          onClick={() => handleRetry(row)}
                          title={row.status === 'failed' ? 'Retry failed send' : 'Resend'}
                        >
                          <FiRotateCcw aria-hidden />{' '}
                          {busy ? 'Sending…' : row.status === 'failed' ? 'Retry' : 'Resend'}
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

      {attachPopup ? (
        <div
          className="plantation-invoice-modal-overlay inv-email-attach-popup-overlay"
          role="presentation"
          onClick={() => setAttachPopup(null)}
        >
          <div
            className="plantation-invoice-modal inv-email-attach-popup"
            role="dialog"
            aria-modal="true"
            aria-labelledby="inv-email-attach-popup-title"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="plantation-invoice-modal-header">
              <div>
                <h2 id="inv-email-attach-popup-title">Attachments</h2>
                <p className="inv-email-attach-popup-meta">
                  {attachPopup.invoiceNo}
                  {attachPopup.recipient ? ` · ${attachPopup.recipient}` : ''}
                  {attachPopup.estateName ? ` · ${attachPopup.estateName}` : ''}
                </p>
              </div>
              <button
                type="button"
                className="plantation-invoice-modal-close"
                onClick={() => setAttachPopup(null)}
                aria-label="Close"
              >
                <FiX aria-hidden />
              </button>
            </header>
            <div className="plantation-invoice-modal-body">
              <ol className="inv-email-attach-popup-list">
                {attachPopup.attachments.map((a, i) => (
                  <li key={`popup-a-${i}`}>
                    <span className="inv-email-attach-popup-name">{attachLabel(a)}</span>
                    {a.kind ? <small>{a.kind}</small> : null}
                  </li>
                ))}
              </ol>
            </div>
            <footer className="plantation-invoice-modal-footer">
              <button
                type="button"
                className="plantation-invoice-btn plantation-invoice-btn-secondary"
                onClick={() => setAttachPopup(null)}
              >
                Close
              </button>
            </footer>
          </div>
        </div>
      ) : null}

      {detailRow ? (
        <div
          className="plantation-invoice-modal-overlay inv-email-attach-popup-overlay"
          role="presentation"
          onClick={() => setDetailRow(null)}
        >
          <div
            className="plantation-invoice-modal inv-email-detail-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="inv-email-detail-title"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="plantation-invoice-modal-header">
              <div>
                <h2 id="inv-email-detail-title">Email details</h2>
                <p className="inv-email-attach-popup-meta">
                  {formatDateTime(detailRow.sentAt)}
                  {detailRow.status ? ` · ${STATUS_LABELS[detailRow.status] || detailRow.status}` : ''}
                  {detailRow.scope ? ` · ${detailRow.scope}` : ''}
                </p>
              </div>
              <button
                type="button"
                className="plantation-invoice-modal-close"
                onClick={() => setDetailRow(null)}
                aria-label="Close"
              >
                <FiX aria-hidden />
              </button>
            </header>
            <div className="plantation-invoice-modal-body inv-email-detail-body">
              <dl className="inv-email-detail-meta">
                <div>
                  <dt>From</dt>
                  <dd>{detailRow.fromEmail || '—'}</dd>
                </div>
                <div>
                  <dt>To</dt>
                  <dd>
                    {detailRow.recipientEmail || '—'}
                    {detailRow.estateName ? ` (${detailRow.estateName})` : ''}
                  </dd>
                </div>
                <div>
                  <dt>Subject</dt>
                  <dd>{detailRow.subject || '— (not stored for older sends)'}</dd>
                </div>
                <div>
                  <dt>Template</dt>
                  <dd>{detailRow.templateCode || '—'}</dd>
                </div>
                <div>
                  <dt>Ref</dt>
                  <dd>
                    {detailRow.invoiceNo || '—'}
                    {detailRow.plantationName ? ` · ${detailRow.plantationName}` : ''}
                  </dd>
                </div>
              </dl>

              <section className="inv-email-detail-section">
                <h3>Attachments</h3>
                {Array.isArray(detailRow.attachments) && detailRow.attachments.length ? (
                  <ul className="inv-email-detail-files">
                    {detailRow.attachments.map((a, i) => (
                      <li key={`detail-a-${i}`}>
                        <strong>{attachLabel(a)}</strong>
                        {a.kind ? <span>{a.kind}</span> : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="inv-email-detail-empty">No attachment metadata logged.</p>
                )}
              </section>

              <section className="inv-email-detail-section">
                <h3>Content</h3>
                {detailRow.bodyHtml ? (
                  <div className="inv-email-detail-preview-frame">
                    <div
                      className="inv-email-detail-preview-html"
                      dangerouslySetInnerHTML={{ __html: detailRow.bodyHtml }}
                    />
                  </div>
                ) : (
                  <p className="inv-email-detail-empty">
                    Body was not stored for this send. New emails after this update will show the full
                    message here.
                  </p>
                )}
              </section>
            </div>
            <footer className="plantation-invoice-modal-footer">
              <button
                type="button"
                className="plantation-invoice-btn plantation-invoice-btn-secondary"
                onClick={() => setDetailRow(null)}
              >
                Close
              </button>
            </footer>
          </div>
        </div>
      ) : null}
    </div>
  );
}
