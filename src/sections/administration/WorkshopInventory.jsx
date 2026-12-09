import React, { useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { FaBoxOpen, FaCheck, FaHandshake, FaCalendarAlt, FaTimes, FaSpinner } from 'react-icons/fa';
import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';
import {
  useGetWorkshopInventoryQuery,
  useReceiveWorkshopInventoryMutation,
  useReleaseWorkshopInventoryMutation,
} from '../../api/services NodeJs/workshopInventoryApi';
import {
  useGetWorkshopStoreBalancesQuery,
  useReceiveWorkshopStoreMutation,
  useRequestMoreWorkshopStoreMutation,
} from '../../api/services NodeJs/workshopStoreApi';
import { useGetPilotsQuery } from '../../api/services NodeJs/accidentReportsApi';
import { withCurrentWingSearch } from '../../config/wingRouteGuard';
import {
  ASSET_REQUEST_PATH,
  ASSET_TRANSFER_PATH,
  isAssetTransferAllowedWing,
  normalizeWingTitle,
} from '../../config/wingHubDisplay';
import {
  AdminPageHeader,
  AdminStockPage,
  AdminToolbar,
} from '../stock-assets/shell/AdminStockShell';

function getUserId() {
  try {
    return JSON.parse(localStorage.getItem('userData') || '{}')?.id || null;
  } catch {
    return null;
  }
}

function WorkshopStoreBalancesPanel() {
  const { data: balances = [], isLoading, refetch } = useGetWorkshopStoreBalancesQuery();
  const [receiveStore] = useReceiveWorkshopStoreMutation();
  const [requestMore] = useRequestMoreWorkshopStoreMutation();
  const [itemId, setItemId] = useState('');
  const [qty, setQty] = useState('');
  const [msg, setMsg] = useState('');

  const onReceive = async () => {
    try {
      await receiveStore({
        inventory_item_id: Number(itemId),
        qty: Number(qty),
        created_by: getUserId(),
      }).unwrap();
      setMsg('Received into workshop store.');
      setItemId('');
      setQty('');
      refetch();
    } catch (e) {
      setMsg(e?.data?.message || e?.message || 'Receive failed');
    }
  };

  const onRequestMore = async () => {
    try {
      const result = await requestMore({
        inventory_item_id: Number(itemId),
        qty: Number(qty),
        requested_by: getUserId(),
      }).unwrap();
      setMsg(result?.message || 'Request recorded.');
      refetch();
    } catch (e) {
      setMsg(e?.data?.message || e?.message || 'Request failed');
    }
  };

  return (
    <div className="admin-stock-body" style={{ marginBottom: 16 }}>
      <div className="admin-stock-stack">
        <h3 style={{ margin: '0 0 8px' }}>Workshop store balances</h3>
        {msg ? <div className="admin-stock-msg admin-stock-msg--ok">{msg}</div> : null}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          <input
            type="number"
            placeholder="Catalog item id"
            value={itemId}
            onChange={(e) => setItemId(e.target.value)}
            className="admin-stock-input"
            style={{ width: 160 }}
          />
          <input
            type="number"
            placeholder="Qty"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            className="admin-stock-input"
            style={{ width: 100 }}
          />
          <button type="button" className="admin-stock-btn admin-stock-btn--primary" onClick={onReceive}>
            Receive to store
          </button>
          <button type="button" className="admin-stock-btn" onClick={onRequestMore}>
            Request more
          </button>
        </div>
        <div className="admin-stock-table-wrap">
          <table className="admin-stock-table">
            <thead>
              <tr>
                <th>Item</th>
                <th>Code</th>
                <th>On hand</th>
                <th>Reserved</th>
                <th>Unit price</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={5}>Loading…</td></tr>
              ) : (balances || []).length === 0 ? (
                <tr><td colSpan={5}>No workshop store balances yet. Receive stock or transfer from central.</td></tr>
              ) : (
                balances.map((b) => (
                  <tr key={b.inventory_item_id || b.id}>
                    <td>{b.item_name || b.inventory_item_id}</td>
                    <td>{b.item_code || '—'}</td>
                    <td>{b.qty_on_hand}</td>
                    <td>{b.qty_reserved}</td>
                    <td>{b.current_unit_price != null ? Number(b.current_unit_price).toFixed(2) : '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function todayYmd() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseYmd(ymd) {
  if (!ymd) return null;
  const parts = String(ymd).split('T')[0].split('-').map(Number);
  if (parts.length < 3) return null;
  const [y, m, d] = parts;
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

function toYmd(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDateTime(v) {
  if (!v) return '—';
  try {
    return new Date(v).toLocaleString();
  } catch {
    return String(v);
  }
}

function formatDateOnly(v) {
  if (!v) return '—';
  try {
    return new Date(v).toLocaleDateString();
  } catch {
    return String(v);
  }
}

function formatSource(row) {
  const type = String(row.source_type || '').toLowerCase();
  if (type === 'maintenance' || row.maintenance_id) {
    return row.maintenance_id ? `Maintenance #${row.maintenance_id}` : 'Maintenance';
  }
  if (type === 'central_issue') {
    const csr = row.central_store_request_no || (row.central_store_request_id ? `#${row.central_store_request_id}` : null);
    return csr ? `CSR ${csr}` : 'Central issue';
  }
  if (type === 'stock_transfer' || type === 'workshop_transfer') {
    return row.source_id ? `Transfer #${row.source_id}` : 'Stock transfer';
  }
  if (row.central_store_request_id || row.central_store_request_no) {
    return `CSR ${row.central_store_request_no || `#${row.central_store_request_id}`}`;
  }
  return '—';
}

function isRepairCompleted(status) {
  return status === 'c' || status === 'pc' || status === 'z';
}

/** Received/in_repair rows can release; maintenance-linked only after repair done. */
function canRelease(row) {
  const s = String(row.status || '').toLowerCase();
  if (s !== 'received' && s !== 'in_repair') return false;
  if (row.maintenance_id && !isRepairCompleted(row.maintenance_status)) return false;
  return true;
}

function releaseBlockedReason(row) {
  const s = String(row.status || '').toLowerCase();
  if (s === 'released') return 'Already released';
  if (s === 'expected') return 'Receive first';
  if (row.maintenance_id && !isRepairCompleted(row.maintenance_status)) {
    return 'Complete repair first';
  }
  return null;
}

function statusChipClass(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'received') return 'admin-stock-chip admin-stock-chip--ok';
  if (s === 'expected') return 'admin-stock-chip admin-stock-chip--warn';
  if (s === 'in_repair') return 'admin-stock-chip';
  if (s === 'released') return 'admin-stock-chip admin-stock-chip--muted';
  return 'admin-stock-chip admin-stock-chip--muted';
}

function formatCategory(row) {
  const fromCatalog = [row.main_category_name, row.sub_category_name].filter(Boolean).join(' / ');
  if (fromCatalog) return fromCatalog;
  const type = String(row.item_type || '').toLowerCase();
  if (type === 'drone') return 'Drone';
  if (type === 'part') return 'Part';
  if (type === 'tool') return 'Tool';
  return '—';
}

const WorkshopInventoryPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const wingTitle = searchParams.get('wing') ? decodeURIComponent(searchParams.get('wing')) : null;
  const allowTransfer = isAssetTransferAllowedWing(normalizeWingTitle(wingTitle));
  const [statusFilter, setStatusFilter] = useState('');
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('ok');
  const [releaseRow, setReleaseRow] = useState(null);
  const [releaseForm, setReleaseForm] = useState({
    released_to: '',
    released_at: todayYmd(),
    notes: '',
  });
  const [releasing, setReleasing] = useState(false);
  const [receivingId, setReceivingId] = useState(null);

  const filters = useMemo(() => {
    const f = {};
    if (statusFilter) f.status = statusFilter;
    return f;
  }, [statusFilter]);

  const { data, isLoading, error, refetch } = useGetWorkshopInventoryQuery(filters);
  const { data: pilotsData } = useGetPilotsQuery();
  const [receiveItem] = useReceiveWorkshopInventoryMutation();
  const [releaseItem] = useReleaseWorkshopInventoryMutation();

  const rows = Array.isArray(data) ? data : [];
  const pilots = useMemo(() => {
    const list = Array.isArray(pilotsData) ? pilotsData : pilotsData ? [pilotsData] : [];
    const byId = new Map();
    list.forEach((pilot) => {
      const id = pilot?.id ?? pilot?.pilot_id ?? pilot?.user_id;
      if (id == null || byId.has(String(id))) return;
      byId.set(String(id), pilot);
    });
    return [...byId.values()].sort((a, b) =>
      String(a?.name || a?.pilot_name || '').localeCompare(String(b?.name || b?.pilot_name || ''))
    );
  }, [pilotsData]);

  const handleReceive = async (row) => {
    if (receivingId || releasing) return;
    const userId = getUserId();
    if (!userId) {
      setMessageType('warn');
      setMessage('Please sign in again.');
      return;
    }
    setReceivingId(row.id);
    try {
      await receiveItem({ id: row.id, received_by: userId }).unwrap();
      setMessageType('ok');
      setMessage(`Received #${row.id} into workshop.`);
      refetch();
    } catch (err) {
      setMessageType('warn');
      setMessage(err?.data?.message || err?.message || 'Receive failed.');
    } finally {
      setReceivingId(null);
    }
  };

  const openRelease = (row) => {
    setReleaseRow(row);
    setReleaseForm({
      released_to: '',
      released_at: todayYmd(),
      notes: '',
    });
  };

  const closeRelease = () => {
    if (releasing) return;
    setReleaseRow(null);
  };

  const submitRelease = async (e) => {
    e.preventDefault();
    if (!releaseRow) return;
    const userId = getUserId();
    if (!userId) {
      setMessageType('warn');
      setMessage('Please sign in again.');
      return;
    }
    const toWhom = String(releaseForm.released_to || '').trim();
    if (!toWhom) {
      setMessageType('warn');
      setMessage('Select a drone pilot to release to.');
      return;
    }
    if (!releaseForm.released_at) {
      setMessageType('warn');
      setMessage('Select a release date.');
      return;
    }
    setReleasing(true);
    try {
      await releaseItem({
        id: releaseRow.id,
        released_by: userId,
        released_to: toWhom,
        released_at: releaseForm.released_at,
        notes: releaseForm.notes || undefined,
      }).unwrap();
      setMessageType('ok');
      setMessage(`Released #${releaseRow.id} to ${toWhom}.`);
      setReleaseRow(null);
      refetch();
    } catch (err) {
      setMessageType('warn');
      setMessage(err?.data?.message || err?.message || 'Release failed.');
    } finally {
      setReleasing(false);
    }
  };

  const goRequestItems = () => {
    navigate(
      withCurrentWingSearch(ASSET_REQUEST_PATH, location.search, location.pathname)
    );
  };

  const goTransfer = () => {
    navigate(
      withCurrentWingSearch(ASSET_TRANSFER_PATH, location.search, location.pathname)
    );
  };

  return (
    <AdminStockPage>
      <AdminPageHeader
        title={(
          <>
            <FaBoxOpen style={{ marginRight: 8, verticalAlign: -2 }} />
            Workshop Store
          </>
        )}
        hint="Workshop store stock balances plus custody of crashed drones — issue parts to technicians, return unused, request more from central / procurement."
        actions={(
          <>
            {allowTransfer ? (
              <button type="button" className="admin-stock-btn" onClick={goTransfer}>
                Asset Transfer
              </button>
            ) : null}
            <button type="button" className="admin-stock-btn admin-stock-btn--primary" onClick={goRequestItems}>
              Asset Request
            </button>
          </>
        )}
      />

      <WorkshopStoreBalancesPanel />

      <div className="admin-stock-body">
        <div className="admin-stock-stack">
          {message ? (
            <div className={`admin-stock-msg admin-stock-msg--${messageType === 'ok' ? 'ok' : 'warn'}`}>
              {message}
            </div>
          ) : null}

          <AdminToolbar>
            <div className="admin-stock-field" style={{ marginBottom: 0, minWidth: 180 }}>
              <label htmlFor="wi-status">Status</label>
              <select
                id="wi-status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">All statuses</option>
                <option value="expected">Expected</option>
                <option value="received">Received</option>
                <option value="in_repair">In repair</option>
                <option value="released">Released</option>
              </select>
            </div>
          </AdminToolbar>

          <div className="admin-stock-table-wrap">
            <table className="admin-stock-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Catalog item</th>
                  <th>Category</th>
                  <th>Qty</th>
                  <th>Serial / tag</th>
                  <th>Source</th>
                  <th>Status</th>
                  <th>Received</th>
                  <th>Released</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr><td colSpan="10" className="admin-stock-empty">Loading…</td></tr>
                ) : error ? (
                  <tr><td colSpan="10" className="admin-stock-empty">Unable to load inventory.</td></tr>
                ) : rows.length ? (
                  rows.map((row) => {
                    const releaseOk = canRelease(row);
                    const blocked = releaseBlockedReason(row);
                    return (
                      <tr key={row.id}>
                        <td>#{row.id}</td>
                        <td>
                          <strong>
                            {row.inventory_item_name
                              || row.label
                              || row.drone_tag
                              || '—'}
                          </strong>
                          {row.inventory_item_code ? (
                            <div style={{ fontSize: 12, color: '#64748b' }}>{row.inventory_item_code}</div>
                          ) : null}
                        </td>
                        <td>{formatCategory(row)}</td>
                        <td>{row.qty != null ? row.qty : '1'}</td>
                        <td>{row.device_serial || row.drone_serial_ref || row.drone_tag_ref || '—'}</td>
                        <td>
                          {formatSource(row)}
                          {row.incident_id ? (
                            <div style={{ fontSize: 12, color: '#64748b' }}>Incident #{row.incident_id}</div>
                          ) : null}
                        </td>
                        <td>
                          <span className={statusChipClass(row.status)}>{row.status}</span>
                        </td>
                        <td>
                          {formatDateTime(row.received_at)}
                          {row.received_by_name ? (
                            <div style={{ fontSize: 12, color: '#64748b' }}>{row.received_by_name}</div>
                          ) : null}
                        </td>
                        <td>
                          {row.status === 'released' ? (
                            <>
                              {formatDateOnly(row.released_at)}
                              {row.released_to ? (
                                <div style={{ fontSize: 12, color: '#64748b' }}>To: {row.released_to}</div>
                              ) : null}
                            </>
                          ) : '—'}
                        </td>
                        <td>
                          {row.status === 'expected' ? (
                            <button
                              type="button"
                              className="admin-stock-btn admin-stock-btn--primary"
                              onClick={() => handleReceive(row)}
                              disabled={Boolean(receivingId) || releasing}
                              aria-busy={receivingId === row.id}
                            >
                              {receivingId === row.id ? (
                                <>
                                  <FaSpinner className="workshop-btn-spinner" aria-hidden /> Receiving…
                                </>
                              ) : (
                                <>
                                  <FaCheck /> Receive
                                </>
                              )}
                            </button>
                          ) : releaseOk ? (
                            <button
                              type="button"
                              className="admin-stock-btn admin-stock-btn--primary"
                              onClick={() => openRelease(row)}
                              disabled={Boolean(receivingId) || releasing}
                            >
                              <FaHandshake /> Release
                            </button>
                          ) : blocked && (row.status === 'received' || row.status === 'in_repair') ? (
                            <span style={{ fontSize: 12, color: '#94a3b8' }} title={blocked}>{blocked}</span>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr><td colSpan="10" className="admin-stock-empty">No workshop inventory items.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {releaseRow ? (
        <div className="admin-stock-modal-overlay" onClick={closeRelease} role="presentation">
          <div
            className="admin-stock-modal"
            style={{ width: 'min(440px, 100%)' }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="wi-release-title"
          >
            <header>
              <h3 id="wi-release-title">
                <FaHandshake style={{ marginRight: 8, verticalAlign: -2 }} />
                Release #{releaseRow.id}
              </h3>
              <button
                type="button"
                className="admin-stock-btn"
                onClick={closeRelease}
                disabled={releasing}
                aria-label="Close"
              >
                <FaTimes />
              </button>
            </header>
            <form onSubmit={submitRelease}>
              <div className="admin-stock-modal-body">
                <p style={{ margin: '0 0 14px', fontSize: 13, color: '#64748b' }}>
                  Hand over{' '}
                  <strong>
                    {releaseRow.inventory_item_name
                      || releaseRow.label
                      || releaseRow.drone_tag
                      || `#${releaseRow.id}`}
                  </strong>
                  {' '}out of workshop custody.
                </p>
                <div className="admin-stock-field">
                  <label htmlFor="wi-released-to">To whom (drone pilot)</label>
                  <select
                    id="wi-released-to"
                    value={releaseForm.released_to}
                    onChange={(e) => setReleaseForm((prev) => ({ ...prev, released_to: e.target.value }))}
                    required
                    autoFocus
                  >
                    <option value="">Select drone pilot…</option>
                    {pilots.map((pilot, index) => {
                      const id = pilot?.id ?? pilot?.pilot_id ?? pilot?.user_id ?? `pilot-${index}`;
                      const name = pilot?.name || pilot?.pilot_name || `Pilot ${id}`;
                      return (
                        <option key={`wi-pilot-${id}-${index}`} value={name}>
                          {name}
                        </option>
                      );
                    })}
                  </select>
                </div>
                <div className="admin-stock-field">
                  <label htmlFor="wi-released-at">Release date</label>
                  <div className="workshop-datepicker-wrap" style={{ maxWidth: '100%' }}>
                    <DatePicker
                      id="wi-released-at"
                      selected={parseYmd(releaseForm.released_at) || parseYmd(todayYmd())}
                      onChange={(date) => setReleaseForm((prev) => ({
                        ...prev,
                        released_at: toYmd(date) || todayYmd(),
                      }))}
                      dateFormat="yyyy-MM-dd"
                      placeholderText="Select date"
                      className="workshop-datepicker-input"
                      calendarClassName="workshop-datepicker-calendar"
                      popperPlacement="bottom-start"
                      portalId="root"
                      showPopperArrow={false}
                      required
                    />
                    <FaCalendarAlt className="workshop-datepicker-icon" aria-hidden />
                  </div>
                </div>
                <div className="admin-stock-field" style={{ marginBottom: 0 }}>
                  <label htmlFor="wi-release-notes">Notes (optional)</label>
                  <textarea
                    id="wi-release-notes"
                    rows={2}
                    value={releaseForm.notes}
                    onChange={(e) => setReleaseForm((prev) => ({ ...prev, notes: e.target.value }))}
                    placeholder="Handover notes"
                  />
                </div>
              </div>
              <div className="admin-stock-modal-footer">
                <button type="button" className="admin-stock-btn" onClick={closeRelease} disabled={releasing}>
                  Cancel
                </button>
                <button type="submit" className="admin-stock-btn admin-stock-btn--primary" disabled={releasing} aria-busy={releasing}>
                  {releasing ? (
                    <>
                      <FaSpinner className="workshop-btn-spinner" aria-hidden /> Releasing…
                    </>
                  ) : 'Confirm release'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </AdminStockPage>
  );
};

export default WorkshopInventoryPage;
