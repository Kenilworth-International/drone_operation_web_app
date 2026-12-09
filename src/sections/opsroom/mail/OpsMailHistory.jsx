import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { toast } from 'react-toastify';
import { Bars } from 'react-loader-spinner';
import { FiEye, FiRefreshCw, FiRotateCcw, FiX } from 'react-icons/fi';
import {
  useGetPlanOpsEmailSettingsQuery,
  useListPlanOpsEmailHistoryQuery,
  useRetryPlanOpsEmailMutation,
} from '../../../api/services NodeJs/planOpsEmailApi';
import { useLazyGetPlantationsListQuery } from '../../../api/services NodeJs/plantationDashboardApi';
import '../../../styles/plantationInvoice.css';
import '../../../styles/invoiceFlows.css';
import '../../../styles/dayendprocess.css';
import '../../../styles/opsMailHistory.css';

const formatDateParts = (d) => {
  if (!d) return { date: '—', time: '' };
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return { date: String(d), time: '' };
  return {
    date: dt.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }),
    time: dt.toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
    }),
  };
};

const formatDateTime = (d) => {
  const { date, time } = formatDateParts(d);
  return time ? `${date}, ${time}` : date;
};

const extractListData = (payload) => {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object') return [];
  if (Array.isArray(payload.data)) return payload.data;
  if (payload.data && Array.isArray(payload.data.data)) return payload.data.data;
  return [];
};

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
  const short = text.length > 90 ? `${text.slice(0, 87)}…` : text;
  return { short, full: text };
};

const STATUS_LABELS = {
  sent: 'Sent',
  failed: 'Failed',
  skipped: 'Skipped',
};

const SOURCE_LABELS = {
  manual: 'Manual',
  auto: 'Auto',
};

const resolveSource = (row) => {
  if (row?.sendSource === 'manual' || row?.sendSource === 'auto') return row.sendSource;
  return row?.actionByName ? 'manual' : 'auto';
};

const resolveSenderLabel = (row) => {
  const source = resolveSource(row);
  if (source === 'manual') return row.actionByName || 'User';
  return 'System';
};

export default function OpsMailHistory() {
  const navigate = useNavigate();
  const routerLocation = useLocation();
  const [triggerPlantationsList] = useLazyGetPlantationsListQuery();
  const [plantations, setPlantations] = useState([]);
  const [plantationFilter, setPlantationFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [searchApplied, setSearchApplied] = useState('');
  const [retryingId, setRetryingId] = useState(null);
  const [detailRow, setDetailRow] = useState(null);

  const { data, isLoading, isFetching, refetch } = useListPlanOpsEmailHistoryQuery({
    plantationId: plantationFilter || undefined,
    status: statusFilter || undefined,
    q: searchApplied || undefined,
    limit: 200,
  });
  const { data: opsEmailSettings } = useGetPlanOpsEmailSettingsQuery();
  const showResendHistory = opsEmailSettings?.showResendHistory !== false;

  const [retryEmail] = useRetryPlanOpsEmailMutation();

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
  const loading = isLoading || isFetching;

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

  return (
    <div className="dayendprocess ops-mail-history">
      <div className="dep-hdr">
        <div className="dep-hdr-left">
          <button
            type="button"
            className="dep-hdr-back"
            onClick={() =>
              navigate({ pathname: '/home/workflowDashboard', search: routerLocation.search })
            }
            title="Back to Workflow Dashboard"
            aria-label="Back to Workflow Dashboard"
          >
            ←
          </button>
          <div className="dep-hdr-title-block">
            <h1 className="dep-hdr-title">Ops mail history</h1>
          </div>
        </div>
      </div>

      <div className="omh-body">
        <div className="omh-toolbar">
          <form className="omh-filters" onSubmit={applySearch}>
            <div className="omh-field">
              <label htmlFor="ops-email-history-plantation">Plantation</label>
              <select
                id="ops-email-history-plantation"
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
            <div className="omh-field">
              <label htmlFor="ops-email-history-status">Status</label>
              <select
                id="ops-email-history-status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">All</option>
                <option value="sent">Sent</option>
                <option value="failed">Failed</option>
                <option value="skipped">Skipped</option>
              </select>
            </div>
            <div className="omh-field">
              <label htmlFor="ops-email-history-search">Search</label>
              <input
                id="ops-email-history-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Plan #, email, estate…"
                autoComplete="off"
              />
            </div>
            <div className="omh-toolbar-actions">
              <button type="submit" className="omh-btn omh-btn--primary">
                Search
              </button>
              <button
                type="button"
                className="omh-btn"
                onClick={() => refetch()}
                disabled={loading}
                title="Refresh"
              >
                <FiRefreshCw aria-hidden />
                Refresh
              </button>
            </div>
          </form>
        </div>

        <div className="omh-meta">
          <p className="omh-hint">
            Auto-sent at least 3 hours after Day End Completed. Open View for subject and body.
          </p>
          {!loading || rows.length > 0 ? (
            <p className="omh-count">
              {total > rows.length ? `${rows.length} of ${total}` : `${total} record${total === 1 ? '' : 's'}`}
            </p>
          ) : null}
        </div>

        {loading && rows.length === 0 ? (
          <div className="omh-loading">
            <Bars height={40} width={40} color="#0f172a" ariaLabel="loading" />
            <span>Loading mail history…</span>
          </div>
        ) : rows.length === 0 ? (
          <div className="omh-empty">
            <span>No ops emails logged yet.</span>
          </div>
        ) : (
          <div className="omh-table-wrap">
            <table className="omh-table">
              <thead>
                <tr>
                  <th className="omh-col-when">When</th>
                  <th className="omh-col-plan">Plan</th>
                  <th className="omh-col-estate">Estate</th>
                  <th className="omh-col-recipient">Recipient</th>
                  <th className="omh-col-status">Delivery</th>
                  <th className="omh-col-origin">Origin</th>
                  <th className="omh-col-actions"> </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const when = formatDateParts(row.sentAt);
                  const source = resolveSource(row);
                  const canRetry =
                    showResendHistory &&
                    (row.status === 'failed' || row.status === 'sent') &&
                    row.recipientEmail &&
                    row.recipientEmail !== '(none)';
                  const busy = retryingId === row.id;
                  const noRecipient =
                    !row.recipientEmail || row.recipientEmail === '(none)';
                  const err =
                    row.errorMessage && row.status !== 'sent'
                      ? formatEmailErrorDisplay(row.errorMessage)
                      : null;
                  const rowClass =
                    row.status === 'failed'
                      ? 'omh-row--failed'
                      : row.status === 'skipped'
                        ? 'omh-row--skipped'
                        : '';

                  return (
                    <tr key={row.id} className={rowClass}>
                      <td className="omh-col-when">
                        <div className="omh-stack omh-mono">
                          <span className="omh-stack__primary">{when.date}</span>
                          <span className="omh-stack__secondary">{when.time || '—'}</span>
                        </div>
                      </td>
                      <td className="omh-col-plan">
                        <div className="omh-stack">
                          <span className="omh-stack__primary">#{row.planId}</span>
                          {row.planDate ? (
                            <span className="omh-stack__secondary omh-mono">{row.planDate}</span>
                          ) : null}
                        </div>
                      </td>
                      <td className="omh-col-estate">
                        <div className="omh-stack">
                          <span className="omh-stack__primary" title={row.estateName || ''}>
                            {row.estateName || '—'}
                          </span>
                          <span className="omh-stack__secondary" title={row.plantationName || ''}>
                            {row.plantationName || '—'}
                          </span>
                        </div>
                      </td>
                      <td className="omh-col-recipient">
                        {noRecipient ? (
                          <span className="omh-recipient omh-recipient--none">No recipient</span>
                        ) : (
                          <span className="omh-recipient" title={row.recipientEmail}>
                            {row.recipientEmail}
                          </span>
                        )}
                      </td>
                      <td className="omh-col-status">
                        <div className="omh-status-block">
                          <span className={`omh-pill omh-pill--${row.status || 'skipped'}`}>
                            {STATUS_LABELS[row.status] || row.status || '—'}
                          </span>
                          {err?.short ? (
                            <span className="omh-status-note" title={err.full}>
                              {err.short}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="omh-col-origin">
                        <div className="omh-origin-block">
                          <span className={`omh-pill omh-pill--${source}`}>
                            {SOURCE_LABELS[source]}
                          </span>
                          <span className="omh-origin-by" title={resolveSenderLabel(row)}>
                            {resolveSenderLabel(row)}
                          </span>
                        </div>
                      </td>
                      <td className="omh-col-actions">
                        <div className="omh-actions">
                          <button
                            type="button"
                            className="omh-icon-btn"
                            onClick={() => setDetailRow(row)}
                            title="View email"
                            aria-label="View email"
                          >
                            <FiEye aria-hidden />
                          </button>
                          {canRetry ? (
                            <button
                              type="button"
                              className="omh-icon-btn"
                              disabled={busy || loading}
                              onClick={() => handleRetry(row)}
                              title={
                                busy
                                  ? 'Sending…'
                                  : row.status === 'failed'
                                    ? 'Retry failed send'
                                    : 'Resend'
                              }
                              aria-label={
                                row.status === 'failed' ? 'Retry failed send' : 'Resend'
                              }
                            >
                              <FiRotateCcw aria-hidden />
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
        )}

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
              aria-labelledby="ops-email-detail-title"
              onClick={(e) => e.stopPropagation()}
            >
              <header className="plantation-invoice-modal-header">
                <div>
                  <h2 id="ops-email-detail-title">Email details</h2>
                  <p className="inv-email-attach-popup-meta">
                    {formatDateTime(detailRow.sentAt)}
                    {detailRow.status
                      ? ` · ${STATUS_LABELS[detailRow.status] || detailRow.status}`
                      : ''}
                    {detailRow.planId ? ` · Plan #${detailRow.planId}` : ''}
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
                <dl className="omh-detail-meta-grid">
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
                    <dd>{detailRow.subject || '—'}</dd>
                  </div>
                  <div>
                    <dt>Origin</dt>
                    <dd>
                      {SOURCE_LABELS[resolveSource(detailRow)]} · {resolveSenderLabel(detailRow)}
                    </dd>
                  </div>
                  <div>
                    <dt>Template</dt>
                    <dd>{detailRow.templateCode || '—'}</dd>
                  </div>
                  <div>
                    <dt>Plan</dt>
                    <dd>
                      #{detailRow.planId}
                      {detailRow.plantationName ? ` · ${detailRow.plantationName}` : ''}
                      {detailRow.estateName ? ` · ${detailRow.estateName}` : ''}
                    </dd>
                  </div>
                </dl>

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
                    <p className="inv-email-detail-empty">Body was not stored for this send.</p>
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
    </div>
  );
}
