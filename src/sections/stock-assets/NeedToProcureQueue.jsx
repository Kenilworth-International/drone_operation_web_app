import React, { useEffect, useMemo, useState } from 'react';
import { FaEye, FaFileAlt, FaShoppingCart } from 'react-icons/fa';
import { useLocation, useNavigate } from 'react-router-dom';
import { withCurrentWingSearch } from '../../config/wingRouteGuard';
import {
  useCreateProcurementRequestMutation,
  useGetNeedToProcureQueueQuery,
} from '../../api/services NodeJs/centralProcurementApi';
import {
  AdminModal,
  AdminPageHeader,
  AdminPanel,
  AdminStatGrid,
  AdminToolbar,
} from './shell/AdminStockShell';

const PAGE_SIZE = 25;
const PROCUREMENT_REQUESTS_PATH = '/home/stock-assets/procurement-process/requests';

function getUserId() {
  try {
    return JSON.parse(localStorage.getItem('userData') || '{}')?.id || null;
  } catch {
    return null;
  }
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
  if (s === 'converted' || s === 'closed') return 'admin-stock-chip admin-stock-chip--ok';
  if (s === 'open' || s === 'pending') return 'admin-stock-chip admin-stock-chip--warn';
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

const NeedToProcureQueue = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [destFilter, setDestFilter] = useState('');
  const [page, setPage] = useState(1);
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('ok');
  const [selectedIds, setSelectedIds] = useState({});
  const [viewItem, setViewItem] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [notes, setNotes] = useState('');

  const {
    data: queueData = [],
    refetch,
    isFetching: loadingQueue,
  } = useGetNeedToProcureQueueQuery({}, { refetchOnMountOrArgChange: true });
  const [createProcurementRequest, { isLoading: creating }] = useCreateProcurementRequestMutation();

  const queue = Array.isArray(queueData) ? queueData : [];

  const summary = useMemo(() => {
    const requestNos = new Set();
    return queue.reduce(
      (acc, row) => {
        acc.lines += 1;
        acc.qty += Number(row.quantity) || 0;
        requestNos.add(row.request_no || row.request_id || row.id);
        if (String(row.destination_type || '').toLowerCase() === 'workshop') acc.workshop += 1;
        if (String(row.destination_type || '').toLowerCase() === 'employee') acc.employee += 1;
        if (String(row.status || '').toLowerCase() === 'open') acc.open += 1;
        if (String(row.status || '').toLowerCase() === 'pending') acc.pending += 1;
        return acc;
      },
      { lines: 0, qty: 0, requests: 0, workshop: 0, employee: 0, open: 0, pending: 0 }
    );
  }, [queue]);

  const summaryWithRequests = useMemo(() => ({
    ...summary,
    requests: new Set(queue.map((row) => row.request_no || row.id)).size,
  }), [queue, summary]);

  const visibleQueue = useMemo(() => {
    let list = queue;
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter((row) => (
        String(row.request_no || '').toLowerCase().includes(q)
        || String(row.item_code || '').toLowerCase().includes(q)
        || String(row.item_name || '').toLowerCase().includes(q)
        || String(row.status || '').toLowerCase().includes(q)
        || String(row.destination_type || '').toLowerCase().includes(q)
        || String(row.requested_for_employee_name || '').toLowerCase().includes(q)
        || String(row.emp_department_name || '').toLowerCase().includes(q)
        || String(row.wing_name || '').toLowerCase().includes(q)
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
  const selectedCount = Object.values(selectedIds).filter(Boolean).length;
  const selectedRows = queue.filter((row) => selectedIds[row.id]);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, destFilter]);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  const toggleSelected = (id, checked) => {
    setSelectedIds((prev) => ({ ...prev, [id]: checked }));
  };

  const togglePage = (checked) => {
    setSelectedIds((prev) => {
      const next = { ...prev };
      pagedQueue.forEach((row) => {
        next[row.id] = checked;
      });
      return next;
    });
  };

  const openCreate = (rows = selectedRows) => {
    if (!rows.length) {
      setMessageType('warn');
      setMessage('Select at least one Need to Procure line.');
      return;
    }
    setViewItem(null);
    setNotes('');
    setShowCreate(true);
  };

  const submitCreate = async (e) => {
    e.preventDefault();
    const ids = selectedRows.map((row) => Number(row.id)).filter((id) => id > 0);
    if (!ids.length) {
      setMessageType('warn');
      setMessage('Select at least one Need to Procure line.');
      return;
    }
    try {
      await createProcurementRequest({
        need_to_procure_ids: ids,
        notes: notes || null,
        requested_by: getUserId(),
      }).unwrap();
      setSelectedIds({});
      setShowCreate(false);
      setNotes('');
      setMessageType('ok');
      setMessage('Selected lines converted to a procurement request.');
      refetch();
    } catch (error) {
      setMessageType('warn');
      setMessage(error?.data?.message || error?.message || 'Failed to create procurement request.');
    }
  };

  return (
    <div className="need-to-procure-container admin-stock-body">
      <AdminPageHeader
        title="Need to Procure Queue"
        hint="Review shortfalls from Central Stores, then convert selected lines into a procurement request."
        actions={(
          <div className="admin-stock-page-actions">
            <button
              type="button"
              className="admin-stock-btn"
              onClick={() => navigate(withCurrentWingSearch(PROCUREMENT_REQUESTS_PATH, location.search, location.pathname))}
            >
              <FaFileAlt /> Procurement requests
            </button>
            <button
              type="button"
              className="admin-stock-btn admin-stock-btn--primary"
              onClick={() => openCreate()}
              disabled={!selectedCount}
            >
              <FaShoppingCart /> Create procurement
            </button>
          </div>
        )}
      />

      <div className="admin-stock-stack">
        {message ? (
          <div className={`admin-stock-msg admin-stock-msg--${messageType === 'ok' ? 'ok' : 'warn'}`}>
            {message}
          </div>
        ) : null}

        <AdminStatGrid
          items={[
            { label: 'Open lines', value: summaryWithRequests.lines, hint: loadingQueue ? 'Refreshing…' : 'Waiting for procurement' },
            { label: 'Requests', value: summaryWithRequests.requests, hint: 'Source store requests' },
            { label: 'Shortage qty', value: summaryWithRequests.qty, hint: 'Total remaining to buy', tone: 'warn' },
            { label: 'Open', value: summaryWithRequests.open, hint: 'Ready to convert' },
            { label: 'Workshop / employee', value: `${summaryWithRequests.workshop} / ${summaryWithRequests.employee}`, hint: 'By destination' },
          ]}
        />

        <AdminToolbar>
          <div className="admin-stock-field" style={{ flex: 1, minWidth: 220, marginBottom: 0 }}>
            <label htmlFor="ntp-search">Find shortage</label>
            <input
              id="ntp-search"
              type="search"
              placeholder="Search request no, item code, or item name…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="admin-stock-field" style={{ minWidth: 180, marginBottom: 0 }}>
            <label htmlFor="ntp-dest-filter">Destination</label>
            <select
              id="ntp-dest-filter"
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
            <label htmlFor="ntp-status-filter">Status</label>
            <select
              id="ntp-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All statuses</option>
              <option value="open">Open</option>
              <option value="pending">Pending</option>
            </select>
          </div>
        </AdminToolbar>

        <AdminPanel>
          <h3 className="admin-stock-section-title">Shortage register</h3>
          <p className="admin-stock-section-hint">
            Shortfalls from Issue move here. Select lines, open a row for detail, then create a procurement request.
            {selectedCount ? ` ${selectedCount} selected.` : ''}
          </p>
          <div className="admin-stock-table-wrap" style={{ boxShadow: 'none' }}>
            <table className="admin-stock-table admin-stock-table--fit">
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label="Select all lines on this page"
                      checked={pagedQueue.length > 0 && pagedQueue.every((row) => selectedIds[row.id])}
                      onChange={(e) => togglePage(e.target.checked)}
                    />
                  </th>
                  <th>Request</th>
                  <th>Item</th>
                  <th>Qty</th>
                  <th>For</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {pagedQueue.length ? (
                  pagedQueue.map((row) => (
                    <tr
                      key={row.id}
                      className="admin-stock-row-click"
                      onClick={() => setViewItem(row)}
                    >
                      <td onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          aria-label={`Select ${row.item_code || row.id}`}
                          checked={Boolean(selectedIds[row.id])}
                          onChange={(e) => toggleSelected(row.id, e.target.checked)}
                        />
                      </td>
                      <td>
                        <strong>{row.request_no || `#${row.id}`}</strong>
                        <div style={{ marginTop: 4 }}>
                          <span className="admin-stock-chip admin-stock-chip--muted">
                            {destinationLabel(row)}
                          </span>
                        </div>
                      </td>
                      <td>
                        <span className="admin-stock-item-code">{row.item_code || `#${row.inventory_item_id}`}</span>
                        <span className="admin-stock-item-name">{row.item_name || '—'}</span>
                      </td>
                      <td>{row.quantity ?? '—'}{row.unit ? ` ${row.unit}` : ''}</td>
                      <td>
                        {destinationFor(row)}
                        {destinationDetail(row) ? (
                          <div style={{ fontSize: 12, color: '#64748b' }}>{destinationDetail(row)}</div>
                        ) : null}
                      </td>
                      <td><span className={statusChipClass(row.status)}>{formatStatus(row.status)}</span></td>
                      <td>
                        <button
                          type="button"
                          className="admin-stock-btn admin-stock-btn--ghost"
                          onClick={(e) => {
                            e.stopPropagation();
                            setViewItem(row);
                          }}
                        >
                          <FaEye /> View
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="7" className="admin-stock-empty">No shortage lines match this filter.</td>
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

      {viewItem ? (
        <AdminModal
          title={`${viewItem.item_code || 'Item'} · ${viewItem.item_name || 'Shortage line'}`}
          onClose={() => setViewItem(null)}
          footer={(
            <>
              <button type="button" className="admin-stock-btn" onClick={() => setViewItem(null)}>Close</button>
              <button
                type="button"
                className="admin-stock-btn admin-stock-btn--primary"
                onClick={() => {
                  setSelectedIds({ [viewItem.id]: true });
                  setViewItem(null);
                  setShowCreate(true);
                }}
              >
                Create procurement
              </button>
            </>
          )}
        >
          <div className="admin-stock-detail-grid">
            <div className="admin-stock-detail-card"><span>Request</span><strong>{viewItem.request_no || '—'}</strong></div>
            <div className="admin-stock-detail-card"><span>Status</span><strong><span className={statusChipClass(viewItem.status)}>{formatStatus(viewItem.status)}</span></strong></div>
            <div className="admin-stock-detail-card"><span>Quantity</span><strong>{viewItem.quantity ?? '—'}{viewItem.unit ? ` ${viewItem.unit}` : ''}</strong></div>
            <div className="admin-stock-detail-card"><span>Destination</span><strong>{destinationLabel(viewItem)}</strong></div>
            <div className="admin-stock-detail-card"><span>For</span><strong>{destinationFor(viewItem)}{destinationDetail(viewItem) ? ` · ${destinationDetail(viewItem)}` : ''}</strong></div>
            <div className="admin-stock-detail-card"><span>Created</span><strong>{formatWhen(viewItem.created_at)}</strong></div>
          </div>
        </AdminModal>
      ) : null}

      {showCreate ? (
        <AdminModal
          title="Create procurement request"
          wide
          onClose={() => setShowCreate(false)}
          footer={(
            <>
              <button type="button" className="admin-stock-btn" onClick={() => setShowCreate(false)}>Cancel</button>
              <button type="submit" form="ntp-create-form" className="admin-stock-btn admin-stock-btn--primary" disabled={creating || !selectedRows.length}>
                {creating ? 'Creating…' : 'Create request'}
              </button>
            </>
          )}
        >
          <form id="ntp-create-form" onSubmit={submitCreate}>
            <p className="admin-stock-section-hint">
              Convert {selectedRows.length} selected shortage line{selectedRows.length === 1 ? '' : 's'} into a procurement request.
            </p>
            <div className="admin-stock-field">
              <label htmlFor="ntp-notes">Notes</label>
              <textarea
                id="ntp-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional note for this procurement request"
              />
            </div>
            <div className="admin-stock-table-wrap" style={{ boxShadow: 'none' }}>
              <table className="admin-stock-table">
                <thead>
                  <tr>
                    <th>Request</th>
                    <th>Item</th>
                    <th>Qty</th>
                    <th>For</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedRows.map((row) => (
                    <tr key={row.id}>
                      <td>{row.request_no || `#${row.id}`}</td>
                      <td>
                        <span className="admin-stock-item-code">{row.item_code}</span>
                        <span className="admin-stock-item-name">{row.item_name}</span>
                      </td>
                      <td>{row.quantity}</td>
                      <td>{destinationFor(row)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </form>
        </AdminModal>
      ) : null}
    </div>
  );
};

export default NeedToProcureQueue;
