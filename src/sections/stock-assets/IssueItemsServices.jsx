import React, { useEffect, useMemo, useState } from 'react';
import { FaClipboardCheck, FaEye, FaShoppingCart } from 'react-icons/fa';
import {
  useGetCentralStoreRequestQuery,
  useGetCentralStoreRequestQueueQuery,
  useIssueCentralStoreItemsMutation,
  useSendRequestToNeedToProcureMutation,
} from '../../api/services NodeJs/centralProcurementApi';
import {
  AdminModal,
  AdminPageHeader,
  AdminPanel,
  AdminStatGrid,
  AdminToolbar,
} from './shell/AdminStockShell';

const PAGE_SIZE = 25;

function getUserId() {
  try {
    return JSON.parse(localStorage.getItem('userData') || '{}')?.id || null;
  } catch {
    return null;
  }
}

function issueErrorMessage(error) {
  if (!error) return 'Action failed.';
  if (typeof error.data === 'string') return error.data;
  return error?.data?.message || error?.error || error?.message || 'Action failed.';
}

function formatWhen(value) {
  return value ? String(value).slice(0, 19).replace('T', ' ') : '—';
}

function formatStatus(status) {
  const text = String(status || '—').replace(/_/g, ' ').trim();
  if (!text || text === '—') return '—';
  return text.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function statusChipClass(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'issued' || s === 'completed' || s === 'closed') return 'admin-stock-chip admin-stock-chip--ok';
  if (s === 'requested' || s === 'pending' || s === 'partial_issued') return 'admin-stock-chip admin-stock-chip--warn';
  return 'admin-stock-chip admin-stock-chip--muted';
}

function destinationLabel(row) {
  const dest = String(row?.destination_type || 'wing').toLowerCase();
  if (dest === 'workshop') return 'Workshop';
  if (dest === 'employee') return 'Employee';
  return row?.wing_name || 'Wing';
}

function destinationFor(row) {
  const dest = String(row?.destination_type || 'wing').toLowerCase();
  if (dest === 'workshop') return 'Workshop';
  if (dest === 'employee') {
    return row.requested_for_employee_name
      || (row.requested_for_employee_id ? `Employee #${row.requested_for_employee_id}` : 'Employee');
  }
  return row.wing_name || '—';
}

function destinationDetail(row) {
  const dest = String(row?.destination_type || '').toLowerCase();
  if (dest === 'employee') {
    if (row.emp_department_name) return row.emp_department_name;
    if (row.requested_for_employee_id && !row.emp_department_id) return 'Senior Management';
    return '';
  }
  if (dest === 'workshop') return '';
  return row.sector_name || '';
}

function remainingOf(row) {
  if (row?.total_remaining_qty != null && row.total_remaining_qty !== '') {
    return Number(row.total_remaining_qty) || 0;
  }
  return (row?.items || []).reduce((sum, item) => sum + (Number(item.remaining_qty) || 0), 0);
}

const IssueItemsServices = () => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [destFilter, setDestFilter] = useState('');
  const [page, setPage] = useState(1);
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('ok');
  const [viewRequestId, setViewRequestId] = useState(null);
  const [issueRequestId, setIssueRequestId] = useState(null);
  const [issueQtyMap, setIssueQtyMap] = useState({});
  const [confirmProcureId, setConfirmProcureId] = useState(null);

  const {
    data: requestQueue = [],
    refetch: refetchQueue,
    isFetching: loadingQueue,
  } = useGetCentralStoreRequestQueueQuery({}, { refetchOnMountOrArgChange: true });
  const detailId = issueRequestId || viewRequestId || confirmProcureId;
  const {
    data: requestDetail,
    isFetching: loadingDetail,
  } = useGetCentralStoreRequestQuery(detailId, { skip: !detailId });
  const [issueCentralStoreItems, { isLoading: issuingItems }] = useIssueCentralStoreItemsMutation();
  const [sendRequestToNeedToProcure, { isLoading: sendingToProcure }] = useSendRequestToNeedToProcureMutation();

  const queue = Array.isArray(requestQueue) ? requestQueue : [];

  const summary = useMemo(() => {
    return queue.reduce(
      (acc, row) => {
        const status = String(row.status || '').toLowerCase();
        acc.total += 1;
        acc.remainingQty += remainingOf(row);
        acc.issuedQty += Number(row.total_issued_qty) || 0;
        if (status === 'requested' || status === 'pending') acc.open += 1;
        if (status === 'partial_issued') acc.partial += 1;
        return acc;
      },
      { total: 0, open: 0, partial: 0, remainingQty: 0, issuedQty: 0 }
    );
  }, [queue]);

  const visibleQueue = useMemo(() => {
    let list = queue;
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter((row) => (
        String(row.request_no || '').toLowerCase().includes(q)
        || String(row.status || '').toLowerCase().includes(q)
        || String(row.destination_type || '').toLowerCase().includes(q)
        || String(row.requested_for_employee_name || '').toLowerCase().includes(q)
        || String(row.emp_department_name || '').toLowerCase().includes(q)
        || String(row.wing_name || '').toLowerCase().includes(q)
        || String(row.remarks || '').toLowerCase().includes(q)
      ));
    }
    if (statusFilter) {
      list = list.filter((row) => String(row.status || '').toLowerCase() === statusFilter);
    }
    if (destFilter) {
      list = list.filter((row) => String(row.destination_type || 'wing').toLowerCase() === destFilter);
    }
    return list;
  }, [queue, search, statusFilter, destFilter]);

  const pageCount = Math.max(1, Math.ceil(visibleQueue.length / PAGE_SIZE));
  const pagedQueue = visibleQueue.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, destFilter]);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  useEffect(() => {
    if (!issueRequestId || !requestDetail?.items?.length || Number(requestDetail.id) !== Number(issueRequestId)) {
      return;
    }
    const next = {};
    requestDetail.items.forEach((item) => {
      const remaining = Number(item.remaining_qty) || 0;
      const stock = Number(item.current_stock) || 0;
      if (remaining <= 0 || stock <= 0) return;
      const qty = Math.min(remaining, stock);
      if (qty > 0) next[item.id] = String(qty);
    });
    setIssueQtyMap(next);
  }, [issueRequestId, requestDetail]);

  const openView = (id) => {
    setIssueRequestId(null);
    setConfirmProcureId(null);
    setViewRequestId(id);
  };

  const openIssue = (id) => {
    setViewRequestId(null);
    setConfirmProcureId(null);
    setIssueQtyMap({});
    setIssueRequestId(id);
  };

  const openProcure = (id) => {
    setViewRequestId(null);
    setIssueRequestId(null);
    setConfirmProcureId(id);
  };

  const closeModals = () => {
    setViewRequestId(null);
    setIssueRequestId(null);
    setConfirmProcureId(null);
    setIssueQtyMap({});
  };

  const submitIssue = async (e) => {
    e.preventDefault();
    if (!issueRequestId) return;
    const payloadItems = Object.entries(issueQtyMap)
      .map(([request_item_id, issued_qty]) => ({
        request_item_id: Number(request_item_id),
        issued_qty: Number(issued_qty),
      }))
      .filter((x) => x.issued_qty > 0);
    if (!payloadItems.length) {
      setMessageType('warn');
      setMessage('Enter at least one issue quantity with remaining qty and available stock.');
      return;
    }
    try {
      await issueCentralStoreItems({
        request_id: Number(issueRequestId),
        issued_by: getUserId(),
        items: payloadItems,
      }).unwrap();
      closeModals();
      setMessageType('ok');
      setMessage('Items issued successfully.');
      refetchQueue();
    } catch (error) {
      setMessageType('warn');
      setMessage(issueErrorMessage(error));
    }
  };

  const submitProcure = async () => {
    if (!confirmProcureId) return;
    try {
      await sendRequestToNeedToProcure({ request_id: Number(confirmProcureId) }).unwrap();
      closeModals();
      setMessageType('ok');
      setMessage('Remaining items moved to Need to Procure Queue.');
      refetchQueue();
    } catch (error) {
      setMessageType('warn');
      setMessage(issueErrorMessage(error) || 'Failed to move remaining items to Need to Procure Queue.');
    }
  };

  const issueReady = Boolean(issueRequestId && requestDetail && Number(requestDetail.id) === Number(issueRequestId));
  const viewReady = Boolean(viewRequestId && requestDetail && Number(requestDetail.id) === Number(viewRequestId));
  const procureReady = Boolean(confirmProcureId && requestDetail && Number(requestDetail.id) === Number(confirmProcureId));

  return (
    <div className="issue-items-container admin-stock-body">
      <AdminPageHeader
        title="Issue Items/Services"
        hint="Open a request, check Central Stores stock against remaining quantity, then issue available items or send shortfalls to procurement."
      />

      <div className="admin-stock-stack">
        {message ? (
          <div className={`admin-stock-msg admin-stock-msg--${messageType === 'ok' ? 'ok' : 'warn'}`}>
            {message}
          </div>
        ) : null}

        <AdminStatGrid
          items={[
            { label: 'Ready to issue', value: summary.total, hint: loadingQueue ? 'Refreshing…' : 'Open and partial requests' },
            { label: 'Waiting', value: summary.open, hint: 'Not yet issued', tone: 'warn' },
            { label: 'Partial issued', value: summary.partial, hint: 'Some qty already issued' },
            { label: 'Issued qty', value: summary.issuedQty, hint: 'Already issued from these requests', tone: 'ok' },
            { label: 'Remaining qty', value: summary.remainingQty, hint: 'Still to issue or procure' },
          ]}
        />

        <AdminToolbar>
          <div className="admin-stock-field" style={{ flex: 1, minWidth: 220, marginBottom: 0 }}>
            <label htmlFor="issue-search">Find request</label>
            <input
              id="issue-search"
              type="search"
              placeholder="Search request no, employee, department, or remarks…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="admin-stock-field" style={{ minWidth: 180, marginBottom: 0 }}>
            <label htmlFor="issue-dest-filter">Destination</label>
            <select
              id="issue-dest-filter"
              value={destFilter}
              onChange={(e) => setDestFilter(e.target.value)}
            >
              <option value="">All destinations</option>
              <option value="workshop">Workshop</option>
              <option value="employee">Employee</option>
              <option value="wing">Wing</option>
            </select>
          </div>
          <div className="admin-stock-field" style={{ minWidth: 180, marginBottom: 0 }}>
            <label htmlFor="issue-status-filter">Status</label>
            <select
              id="issue-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All statuses</option>
              <option value="requested">Requested</option>
              <option value="partial_issued">Partial issued</option>
            </select>
          </div>
        </AdminToolbar>

        <AdminPanel>
          <h3 className="admin-stock-section-title">Issue register</h3>
          <p className="admin-stock-section-hint">
            Open a row to review stock, issue quantities, or send remaining quantity to Need to Procure.
          </p>
          <div className="admin-stock-table-wrap" style={{ boxShadow: 'none' }}>
            <table className="admin-stock-table admin-stock-table--fit">
              <thead>
                <tr>
                  <th>Request</th>
                  <th>For</th>
                  <th>Status</th>
                  <th>Issued</th>
                  <th>Remaining</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {pagedQueue.length ? (
                  pagedQueue.map((row) => (
                    <tr
                      key={row.id}
                      className="admin-stock-row-click"
                      onClick={() => openView(row.id)}
                    >
                      <td>
                        <strong>{row.request_no || `#${row.id}`}</strong>
                        <div style={{ marginTop: 4 }}>
                          <span className="admin-stock-chip admin-stock-chip--muted">
                            {destinationLabel(row)}
                          </span>
                        </div>
                      </td>
                      <td>
                        {destinationFor(row)}
                        {destinationDetail(row) ? (
                          <div style={{ fontSize: 12, color: '#64748b' }}>{destinationDetail(row)}</div>
                        ) : null}
                      </td>
                      <td><span className={statusChipClass(row.status)}>{formatStatus(row.status)}</span></td>
                      <td>{row.total_issued_qty ?? '—'}</td>
                      <td>{row.total_remaining_qty ?? '—'}</td>
                      <td>
                        <div className="admin-stock-page-actions">
                          <button
                            type="button"
                            className="admin-stock-btn admin-stock-btn--ghost"
                            onClick={(e) => {
                              e.stopPropagation();
                              openView(row.id);
                            }}
                          >
                            <FaEye /> View
                          </button>
                          <button
                            type="button"
                            className="admin-stock-btn admin-stock-btn--ghost"
                            onClick={(e) => {
                              e.stopPropagation();
                              openIssue(row.id);
                            }}
                          >
                            <FaClipboardCheck /> Issue
                          </button>
                          <button
                            type="button"
                            className="admin-stock-btn admin-stock-btn--ghost"
                            onClick={(e) => {
                              e.stopPropagation();
                              openProcure(row.id);
                            }}
                          >
                            <FaShoppingCart /> Procure
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="6" className="admin-stock-empty">No open requests match this filter.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="admin-stock-pager">
            <span>
              Showing {visibleQueue.length ? ((page - 1) * PAGE_SIZE) + 1 : 0}
              –
              {Math.min(page * PAGE_SIZE, visibleQueue.length)} of {visibleQueue.length}
            </span>
            <div className="admin-stock-page-actions">
              <button type="button" className="admin-stock-btn" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Previous
              </button>
              <span>Page {page} of {pageCount}</span>
              <button type="button" className="admin-stock-btn" disabled={page >= pageCount} onClick={() => setPage((p) => p + 1)}>
                Next
              </button>
            </div>
          </div>
        </AdminPanel>
      </div>

      {viewRequestId ? (
        <AdminModal
          title={viewReady ? `Request ${requestDetail.request_no || `#${viewRequestId}`}` : `Request #${viewRequestId}`}
          wide
          onClose={closeModals}
          footer={(
            <>
              <button type="button" className="admin-stock-btn" onClick={closeModals}>Close</button>
              <button
                type="button"
                className="admin-stock-btn"
                disabled={!viewReady || remainingOf(requestDetail) <= 0}
                onClick={() => openProcure(viewRequestId)}
              >
                <FaShoppingCart /> Send remaining to procure
              </button>
              <button
                type="button"
                className="admin-stock-btn admin-stock-btn--primary"
                disabled={!viewReady}
                onClick={() => openIssue(viewRequestId)}
              >
                Issue items
              </button>
            </>
          )}
        >
          {loadingDetail || !viewReady ? (
            <p className="admin-stock-section-hint">Loading request details…</p>
          ) : (
            <>
              <div className="admin-stock-detail-grid" style={{ marginBottom: 16 }}>
                <div className="admin-stock-detail-card"><span>Status</span><strong><span className={statusChipClass(requestDetail.status)}>{formatStatus(requestDetail.status)}</span></strong></div>
                <div className="admin-stock-detail-card"><span>Destination</span><strong>{destinationLabel(requestDetail)}</strong></div>
                <div className="admin-stock-detail-card"><span>For</span><strong>{destinationFor(requestDetail)}{destinationDetail(requestDetail) ? ` · ${destinationDetail(requestDetail)}` : ''}</strong></div>
                <div className="admin-stock-detail-card"><span>Created</span><strong>{formatWhen(requestDetail.created_at)}</strong></div>
                <div className="admin-stock-detail-card"><span>Remarks</span><strong>{requestDetail.remarks || '—'}</strong></div>
                <div className="admin-stock-detail-card"><span>Lines</span><strong>{(requestDetail.items || []).length}</strong></div>
              </div>
              <div className="admin-stock-table-wrap" style={{ boxShadow: 'none' }}>
                <table className="admin-stock-table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Requested</th>
                      <th>Issued</th>
                      <th>Remaining</th>
                      <th>Central Stores</th>
                      <th>Line status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(requestDetail.items || []).length ? (
                      requestDetail.items.map((item) => {
                        const remaining = Number(item.remaining_qty) || 0;
                        const stock = Number(item.current_stock) || 0;
                        const short = remaining > 0 && stock < remaining;
                        return (
                          <tr key={item.id}>
                            <td>
                              <span className="admin-stock-item-code">{item.item_code || `#${item.inventory_item_id}`}</span>
                              <span className="admin-stock-item-name">{item.item_name || '—'}</span>
                            </td>
                            <td>{item.requested_qty ?? '—'}</td>
                            <td>{item.issued_qty ?? '—'}</td>
                            <td>{item.remaining_qty ?? '—'}</td>
                            <td>
                              {item.current_stock ?? '—'}
                              {short ? <div style={{ fontSize: 12, color: '#b45309' }}>Short of remaining qty</div> : null}
                            </td>
                            <td><span className={statusChipClass(item.status)}>{formatStatus(item.status)}</span></td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan="6" className="admin-stock-empty">No lines on this request.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </AdminModal>
      ) : null}

      {issueRequestId ? (
        <AdminModal
          title={issueReady ? `Issue ${requestDetail.request_no || `#${issueRequestId}`}` : `Issue request #${issueRequestId}`}
          wide
          onClose={closeModals}
          footer={(
            <>
              <button type="button" className="admin-stock-btn" onClick={closeModals}>Cancel</button>
              <button type="submit" form="issue-items-form" className="admin-stock-btn admin-stock-btn--primary" disabled={issuingItems || !issueReady}>
                {issuingItems ? 'Issuing…' : 'Issue selected'}
              </button>
            </>
          )}
        >
          {loadingDetail || !issueReady ? (
            <p className="admin-stock-section-hint">Loading issue lines…</p>
          ) : (
            <form id="issue-items-form" onSubmit={submitIssue}>
              <p className="admin-stock-section-hint">
                Destination: {destinationLabel(requestDetail)}
                {destinationFor(requestDetail) !== destinationLabel(requestDetail) ? ` · ${destinationFor(requestDetail)}` : ''}
                {destinationDetail(requestDetail) ? ` (${destinationDetail(requestDetail)})` : ''}
                . Issue quantity cannot exceed remaining quantity or Central Stores stock.
              </p>
              {(requestDetail.items || []).map((item) => {
                const remaining = Number(item.remaining_qty) || 0;
                const stock = Number(item.current_stock) || 0;
                const noStock = remaining > 0 && stock <= 0;
                const maxQty = Math.min(remaining, stock > 0 ? stock : remaining);
                return (
                  <div key={item.id} className="admin-stock-issue-line">
                    <div>
                      <span className="admin-stock-item-code">{item.item_code} — {item.item_name}</span>
                      <span className="admin-stock-item-name">
                        Remaining {item.remaining_qty} · Central Stores {item.current_stock}
                        {noStock ? ' · no stock, send remaining to procure' : ''}
                      </span>
                    </div>
                    <div className="admin-stock-field" style={{ marginBottom: 0 }}>
                      <label htmlFor={`issue-item-qty-${item.id}`}>Issue qty</label>
                      <input
                        id={`issue-item-qty-${item.id}`}
                        type="number"
                        min="0"
                        step="0.01"
                        max={maxQty}
                        value={issueQtyMap[item.id] ?? ''}
                        onChange={(e) => setIssueQtyMap((prev) => ({ ...prev, [item.id]: e.target.value }))}
                        placeholder="Qty"
                        disabled={remaining <= 0 || stock <= 0}
                      />
                    </div>
                  </div>
                );
              })}
            </form>
          )}
        </AdminModal>
      ) : null}

      {confirmProcureId ? (
        <AdminModal
          title="Send remaining to Need to Procure"
          onClose={closeModals}
          footer={(
            <>
              <button type="button" className="admin-stock-btn" onClick={closeModals}>Cancel</button>
              <button type="button" className="admin-stock-btn admin-stock-btn--primary" disabled={sendingToProcure || !procureReady} onClick={submitProcure}>
                {sendingToProcure ? 'Sending…' : 'Send remaining'}
              </button>
            </>
          )}
        >
          {loadingDetail || !procureReady ? (
            <p className="admin-stock-section-hint">Loading request details…</p>
          ) : (
            <>
              <p className="admin-stock-section-hint">
                Move remaining quantity on {requestDetail.request_no || `#${confirmProcureId}`} to the Need to Procure Queue.
                This request will leave the issue register.
              </p>
              <div className="admin-stock-table-wrap" style={{ boxShadow: 'none' }}>
                <table className="admin-stock-table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Remaining</th>
                      <th>Central Stores</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(requestDetail.items || []).filter((item) => Number(item.remaining_qty) > 0).map((item) => (
                      <tr key={item.id}>
                        <td>
                          <span className="admin-stock-item-code">{item.item_code}</span>
                          <span className="admin-stock-item-name">{item.item_name}</span>
                        </td>
                        <td>{item.remaining_qty}</td>
                        <td>{item.current_stock}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </AdminModal>
      ) : null}
    </div>
  );
};

export default IssueItemsServices;
