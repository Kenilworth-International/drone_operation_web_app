import React, { useState, useMemo, useEffect } from 'react';
import { FaEye, FaEdit, FaCheck, FaExclamationTriangle, FaBan, FaBoxOpen, FaFileAlt, FaCalendarAlt, FaHandshake, FaTimes, FaSpinner } from 'react-icons/fa';
import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';
import {
  useGetMaintenanceQuery,
  useUpdateMaintenanceStatusMutation,
} from '../../api/services NodeJs/maintenanceApi';
import {
  useReceiveByMaintenanceMutation,
  useReleaseByMaintenanceMutation,
} from '../../api/services NodeJs/workshopInventoryApi';
import { useCreateWorkshopAccidentReportMutation } from '../../api/services NodeJs/investigationWorkflowApi';
import { useGetPilotsQuery } from '../../api/services NodeJs/accidentReportsApi';
import { useLocation, useNavigate } from 'react-router-dom';
import { withCurrentWingSearch } from '../../config/wingRouteGuard';

function isRepairCompletedStatus(status) {
  return status === 'c' || status === 'pc' || status === 'z';
}

function isInventoryReleased(record) {
  return String(record?.workshop_inventory_status || '').toLowerCase() === 'released';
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
  if (parts.length < 3 || parts.some((n) => !n && n !== 0)) return null;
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

/**
 * Workshop floor queue — approved incident jobs only:
 * Receive → Accident report (Doc A) → repair status.
 */
export default function WorkshopFloorPanel() {
  const navigate = useNavigate();
  const location = useLocation();
  const [statusFilter, setStatusFilter] = useState('p');
  const [searchTerm, setSearchTerm] = useState('');
  const [selected, setSelected] = useState(null);
  const [showDetails, setShowDetails] = useState(false);
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [statusForm, setStatusForm] = useState({
    status: 'p',
    status_reason: '',
    completed_date: '',
    repair_notes: '',
  });
  const [showReleaseModal, setShowReleaseModal] = useState(false);
  const [releaseForm, setReleaseForm] = useState({
    released_to: '',
    released_at: todayYmd(),
    notes: '',
  });
  const [releasing, setReleasing] = useState(false);
  const [statusSaving, setStatusSaving] = useState(false);
  /** e.g. receive:5 | doc:5 — blocks double-clicks on row actions */
  const [busyAction, setBusyAction] = useState(null);
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('');

  const rowActionsBusy = Boolean(busyAction);

  const runBusy = async (key, fn) => {
    if (busyAction || statusSaving || releasing) return;
    setBusyAction(key);
    try {
      await fn();
    } finally {
      setBusyAction(null);
    }
  };

  const BusyIcon = ({ actionKey, children }) => (
    busyAction === actionKey
      ? <FaSpinner className="workshop-btn-spinner" aria-hidden />
      : children
  );

  const userData = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem('userData') || '{}');
    } catch {
      return {};
    }
  }, []);

  const isTechnician = String(userData?.job_role || '').trim().toLowerCase() === 'tec';
  const userId = userData?.id || null;

  const queryFilters = useMemo(() => {
    const f = { workshop: 1 };
    if (statusFilter) f.status = statusFilter;
    if (isTechnician && userId) f.technician_id = userId;
    return f;
  }, [statusFilter, isTechnician, userId]);

  const { data: maintenanceData, isLoading, error, refetch } = useGetMaintenanceQuery(queryFilters);
  const [updateStatus] = useUpdateMaintenanceStatusMutation();
  const [receiveByMaintenance] = useReceiveByMaintenanceMutation();
  const [releaseByMaintenance] = useReleaseByMaintenanceMutation();
  const [createWorkshopReport] = useCreateWorkshopAccidentReportMutation();
  const { data: pilotsData } = useGetPilotsQuery();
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

  const handleReceive = async (record) => {
    if (!userId) {
      setMessage('Please sign in again.');
      setMessageType('warning');
      return;
    }
    await runBusy(`receive:${record.id}`, async () => {
      try {
        await receiveByMaintenance({ maintenanceId: record.id, received_by: userId }).unwrap();
        setMessage(`Job #${record.id} received into workshop inventory.`);
        setMessageType('success');
        refetch();
      } catch (err) {
        setMessage(err?.data?.message || err?.message || 'Could not receive item.');
        setMessageType('warning');
      }
    });
  };

  const handleOpenAccidentReport = async (record) => {
    if (!record.incident_id) {
      setMessage('No linked incident for accident report.');
      setMessageType('warning');
      return;
    }
    await runBusy(`doc:${record.id}`, async () => {
      try {
        const report = await createWorkshopReport({
          incident_id: record.incident_id,
          maintenance_id: record.id,
          workshop_inventory_id: record.workshop_inventory_id || null,
          created_by: userId,
        }).unwrap();
        navigate(
          withCurrentWingSearch(
            `/home/workshop-accident-report/${report.id}`,
            location.search,
            location.pathname
          )
        );
      } catch (err) {
        setMessage(err?.data?.message || err?.message || 'Could not open accident report.');
        setMessageType('warning');
      }
    });
  };

  const records = Array.isArray(maintenanceData)
    ? maintenanceData
    : maintenanceData
      ? [maintenanceData]
      : [];

  const suggestionText = (r) =>
    r?.suggestions || r?.incident_approval_suggestions || r?.description || '';

  const workshopJobs = useMemo(() => {
    let list = records.filter((r) => r && r.id && r.incident_id);
    list = [...list].sort((a, b) => {
      const ad = a.incident_approved_at ? new Date(a.incident_approved_at).getTime() : 0;
      const bd = b.incident_approved_at ? new Date(b.incident_approved_at).getTime() : 0;
      if (bd !== ad) return bd - ad;
      return (b.id || 0) - (a.id || 0);
    });
    const term = searchTerm.trim().toLowerCase();
    if (!term) return list;
    return list.filter((r) => {
      const sug = suggestionText(r);
      return (
        String(r.id || '').includes(term)
        || String(r.incident_id || '').includes(term)
        || (r.drone_tag && String(r.drone_tag).toLowerCase().includes(term))
        || (r.drone_serial && String(r.drone_serial).toLowerCase().includes(term))
        || (r.incident_device_serial && String(r.incident_device_serial).toLowerCase().includes(term))
        || (r.incident_equipment_label && String(r.incident_equipment_label).toLowerCase().includes(term))
        || (r.incident_equipment_type_name && String(r.incident_equipment_type_name).toLowerCase().includes(term))
        || (r.description && String(r.description).toLowerCase().includes(term))
        || (sug && String(sug).toLowerCase().includes(term))
        || (r.technician_name && String(r.technician_name).toLowerCase().includes(term))
      );
    });
  }, [records, searchTerm]);

  useEffect(() => {
    if (!message || messageType !== 'success') return undefined;
    const t = setTimeout(() => {
      setMessage('');
      setMessageType('');
    }, 3000);
    return () => clearTimeout(t);
  }, [message, messageType]);

  const formatDate = (date) => {
    if (!date) return 'N/A';
    try {
      return new Date(date).toLocaleDateString();
    } catch {
      return date;
    }
  };

  const getStatusBadge = (status) => {
    const statusConfig = {
      p: { label: 'Pending', color: '#f59e0b', icon: FaExclamationTriangle },
      c: { label: 'Complete', color: '#10b981', icon: FaCheck },
      pc: { label: 'Partially Complete', color: '#3b82f6', icon: FaEdit },
      z: { label: 'Cannot Rebuild', color: '#ef4444', icon: FaBan },
    };
    const config = statusConfig[status] || statusConfig.p;
    const Icon = config.icon;
    return (
      <span
        className="maintenance-status-badge-maintenance"
        style={{ backgroundColor: `${config.color}20`, color: config.color }}
      >
        <Icon style={{ marginRight: '4px' }} />
        {config.label}
      </span>
    );
  };

  const practicalCheckDone = (record) =>
    String(record?.practical_check_done || '').toLowerCase() === 'yes';

  const assetLabel = (record) =>
    record?.drone_tag
    || record?.incident_equipment_label
    || record?.incident_equipment_type_name
    || record?.drone_serial
    || record?.incident_device_serial
    || null;

  const assetSerial = (record) => {
    const serial = record?.drone_serial || record?.incident_device_serial || null;
    const label = assetLabel(record);
    if (!serial) return null;
    if (label && String(label).includes(String(serial))) return null;
    return serial;
  };

  const openStatus = (record) => {
    const phase = String(record?.workshop_phase || '').toLowerCase();
    if (record?.incident_id && phase && phase !== 'repair' && phase !== 'done') {
      setMessage(
        phase === 'awaiting_approval'
          ? 'Estimate is awaiting Fleet approval before repair can be updated.'
          : 'Submit and approve the workshop estimate before updating repair status.'
      );
      setMessageType('warning');
      return;
    }
    if (record?.incident_id && !practicalCheckDone(record)) {
      setMessage('Complete practical check on the workshop accident report before updating repair status.');
      setMessageType('warning');
      return;
    }
    setSelected(record);
    const existingDate = record.completed_date
      ? String(record.completed_date).split('T')[0]
      : '';
    setStatusForm({
      status: record.status || 'p',
      status_reason: record.status_reason || '',
      completed_date: existingDate || todayYmd(),
      repair_notes: record.repair_notes || '',
    });
    setShowStatusModal(true);
  };

  const closeStatus = () => {
    setShowStatusModal(false);
    setSelected(null);
    setStatusForm({ status: 'p', status_reason: '', completed_date: '', repair_notes: '' });
  };

  const submitStatus = async (e) => {
    e.preventDefault();
    if (!selected || statusSaving) return;
    if ((statusForm.status === 'c' || statusForm.status === 'pc') && !String(statusForm.repair_notes || '').trim()) {
      setMessage('Please enter what was repaired.');
      setMessageType('warning');
      return;
    }
    const nextStatus = statusForm.status;
    const jobId = selected.id;
    setStatusSaving(true);
    try {
      await updateStatus({
        id: jobId,
        status: nextStatus,
        status_reason: statusForm.status_reason,
        completed_date: statusForm.completed_date || null,
        repair_notes: statusForm.repair_notes || null,
      }).unwrap();
      closeStatus();
      refetch();
      if (isRepairCompletedStatus(nextStatus)) {
        setMessage(`Job #${jobId} repair logged — use Release to hand the asset out of workshop.`);
        setMessageType('success');
      } else {
        setMessage('Job status updated.');
        setMessageType('success');
      }
    } catch (err) {
      setMessage(err?.data?.message || err?.message || 'Could not update status.');
      setMessageType('warning');
    } finally {
      setStatusSaving(false);
    }
  };

  const canReleaseJob = (record) =>
    Boolean(record?.workshop_received_at)
    && isRepairCompletedStatus(record?.status)
    && !isInventoryReleased(record);

  const openRelease = (record) => {
    if (!canReleaseJob(record)) {
      if (!isRepairCompletedStatus(record?.status)) {
        setMessage('Complete the repair status before releasing.');
        setMessageType('warning');
      } else if (isInventoryReleased(record)) {
        setMessage('This asset is already released.');
        setMessageType('warning');
      } else {
        setMessage('Receive the asset into workshop before releasing.');
        setMessageType('warning');
      }
      return;
    }
    setSelected(record);
    setReleaseForm({
      released_to: '',
      released_at: todayYmd(),
      notes: '',
    });
    setShowReleaseModal(true);
  };

  const closeRelease = () => {
    if (releasing) return;
    setShowReleaseModal(false);
    setReleaseForm({ released_to: '', released_at: todayYmd(), notes: '' });
  };

  const submitRelease = async (e) => {
    e.preventDefault();
    if (!selected) return;
    if (!userId) {
      setMessage('Please sign in again.');
      setMessageType('warning');
      return;
    }
    const toWhom = String(releaseForm.released_to || '').trim();
    if (!toWhom) {
      setMessage('Select a drone pilot to release to.');
      setMessageType('warning');
      return;
    }
    if (!releaseForm.released_at) {
      setMessage('Select a release date.');
      setMessageType('warning');
      return;
    }
    const jobId = selected.id;
    setReleasing(true);
    try {
      await releaseByMaintenance({
        maintenanceId: jobId,
        released_by: userId,
        released_to: toWhom,
        released_at: releaseForm.released_at,
        notes: releaseForm.notes || undefined,
      }).unwrap();
      setShowReleaseModal(false);
      setSelected(null);
      setReleaseForm({ released_to: '', released_at: todayYmd(), notes: '' });
      refetch();
      setMessage(`Job #${jobId} released to ${toWhom}.`);
      setMessageType('success');
    } catch (err) {
      setMessage(err?.data?.message || err?.message || 'Could not release item.');
      setMessageType('warning');
    } finally {
      setReleasing(false);
    }
  };

  const floorStep = (record) => {
    const phase = String(record?.workshop_phase || '').toLowerCase();
    if (!record.workshop_received_at) {
      return { key: 'receive', label: '1 · Receive' };
    }
    if (phase === 'estimate' || (!phase && !practicalCheckDone(record))) {
      return { key: 'estimate', label: '2 · Estimate (Doc A)' };
    }
    if (phase === 'awaiting_approval') {
      return { key: 'approval', label: '3 · Await approval' };
    }
    if (phase === 'repair' || phase === 'done' || practicalCheckDone(record)) {
      if (record.status === 'p' && phase !== 'done') {
        return { key: 'repair', label: '4 · Repair' };
      }
      if (isInventoryReleased(record)) {
        return { key: 'done', label: '5 · Released' };
      }
      if (isRepairCompletedStatus(record.status)) {
        return { key: 'release', label: '5 · Release' };
      }
      return { key: 'done', label: '4 · Repair logged' };
    }
    return { key: 'estimate', label: '2 · Estimate (Doc A)' };
  };

  return (
    <div className="workshop-floor-panel">
      

      <ol className="workshop-procedure-strip" aria-label="Incident workshop procedure">
        <li>
          <FaBoxOpen aria-hidden />
          <span>Receive</span>
        </li>
        <li>
          <FaFileAlt aria-hidden />
          <span>Estimate (Doc A 2–3)</span>
        </li>
        <li>
          <FaEdit aria-hidden />
          <span>Await approval → Repair</span>
        </li>
        <li>
          <FaHandshake aria-hidden />
          <span>Release</span>
        </li>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="maintenance-filter-select-maintenance"
          style={{ minWidth: 160 }}
          aria-label="Filter by repair status"
        >
          <option value="p">Pending</option>
          <option value="c">Complete</option>
          <option value="pc">Partially Complete</option>
          <option value="z">Cannot Rebuild</option>
          <option value="">All statuses</option>
        </select>
      </ol>

      {message ? (
        <div className={`maintenance-feedback-maintenance ${messageType}`}>{message}</div>
      ) : null}

      <div className="workshop-floor-toolbar">
        <input
          type="text"
          placeholder="Search job, incident, serial, suggestions…"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="maintenance-search-input-maintenance"
        />
        <div className="workshop-floor-count">
          {isLoading ? 'Loading…' : `${workshopJobs.length} in queue`}
        </div>
      </div>

      <div className="maintenance-table-wrapper-maintenance">
        <table className="maintenance-table-maintenance">
          <thead>
            <tr>
              <th>Job</th>
              <th>Incident</th>
              <th>Asset</th>
              <th>Step</th>
              <th>Technician</th>
              <th>Scheduled</th>
              <th>Repair status</th>
              <th>Instructions</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan="9" className="maintenance-loading-cell-maintenance">
                  Loading incident workshop queue…
                </td>
              </tr>
            ) : error ? (
              <tr>
                <td colSpan="9" className="maintenance-error-cell-maintenance">
                  Unable to load jobs. Refresh and try again.
                </td>
              </tr>
            ) : workshopJobs.length > 0 ? (
              workshopJobs.map((record) => {
                const step = floorStep(record);
                return (
                  <tr key={`workshop-${record.id}`}>
                    <td>#{record.id}</td>
                    <td>{record.incident_id ? `#${record.incident_id}` : '—'}</td>
                    <td>
                      {assetLabel(record) || 'N/A'}
                      {assetSerial(record) ? (
                        <div style={{ fontSize: 12, color: '#64748b' }}>{assetSerial(record)}</div>
                      ) : null}
                    </td>
                    <td>
                      <span className={`workshop-step-chip workshop-step-chip--${step.key}`}>
                        {step.label}
                      </span>
                      {record.workshop_received_at ? (
                        <div className="workshop-step-meta">
                          Received {formatDate(record.workshop_received_at)}
                        </div>
                      ) : null}
                    </td>
                    <td>{record.technician_name || 'Unassigned'}</td>
                    <td>{formatDate(record.scheduled_date)}</td>
                    <td>{getStatusBadge(record.status)}</td>
                    <td className="maintenance-description-cell-maintenance">
                      {(suggestionText(record) || '—').length > 60
                        ? `${String(suggestionText(record)).slice(0, 60)}…`
                        : (suggestionText(record) || '—')}
                    </td>
                    <td>
                      <div className="maintenance-actions-maintenance">
                        {!record.workshop_received_at ? (
                          <button
                            type="button"
                            onClick={() => handleReceive(record)}
                            className="maintenance-action-button-maintenance workshop-action--primary"
                            title="1 · Receive into workshop inventory"
                            disabled={rowActionsBusy}
                            aria-busy={busyAction === `receive:${record.id}`}
                          >
                            <BusyIcon actionKey={`receive:${record.id}`}>
                              <FaBoxOpen />
                            </BusyIcon>
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => handleOpenAccidentReport(record)}
                          className="maintenance-action-button-maintenance"
                          title="2 · Workshop accident report (Doc A)"
                          disabled={rowActionsBusy}
                          aria-busy={busyAction === `doc:${record.id}`}
                        >
                          <BusyIcon actionKey={`doc:${record.id}`}>
                            <FaFileAlt />
                          </BusyIcon>
                        </button>
                        <button
                          type="button"
                          onClick={() => openStatus(record)}
                          className="maintenance-action-button-maintenance"
                          disabled={rowActionsBusy || (Boolean(record.incident_id) && !practicalCheckDone(record))}
                          title={
                            record.incident_id && !practicalCheckDone(record)
                              ? 'Complete practical check on Doc A first'
                              : 'Update repair status'
                          }
                        >
                          <FaEdit />
                        </button>
                        {canReleaseJob(record) ? (
                          <button
                            type="button"
                            onClick={() => openRelease(record)}
                            className="maintenance-action-button-maintenance workshop-action--primary"
                            title="5 · Release from workshop (to whom + date)"
                            disabled={rowActionsBusy}
                          >
                            <FaHandshake />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => {
                            setSelected(record);
                            setShowDetails(true);
                          }}
                          className="maintenance-action-button-maintenance"
                          title="View details"
                          disabled={rowActionsBusy}
                        >
                          <FaEye />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan="9" className="maintenance-empty-cell-maintenance">
                  No approved incident jobs here yet. Use the Maintenance tab to add or track
                  jobs; after incident approval they appear here for receive and Doc A.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {showDetails && selected ? (
        <div className="maintenance-modal-overlay-maintenance">
          <div className="maintenance-modal-content-maintenance">
            <div className="maintenance-modal-header-maintenance">
              <h2>Incident job #{selected.id}</h2>
              <button
                type="button"
                onClick={() => {
                  setShowDetails(false);
                  setSelected(null);
                }}
                className="maintenance-modal-close-maintenance"
              >
                ×
              </button>
            </div>
            <div className="maintenance-modal-details-grid-maintenance">
              <div><strong>Incident:</strong> {selected.incident_id ? `#${selected.incident_id}` : 'N/A'}</div>
              <div><strong>Asset:</strong> {assetLabel(selected) || 'N/A'}</div>
              <div><strong>Technician:</strong> {selected.technician_name || 'N/A'}</div>
              <div>
                <strong>Workshop received:</strong>{' '}
                {selected.workshop_received_at
                  ? `${formatDate(selected.workshop_received_at)}${selected.workshop_received_by_name ? ` · ${selected.workshop_received_by_name}` : ''}`
                  : 'Not yet received'}
              </div>
              <div><strong>Scheduled:</strong> {formatDate(selected.scheduled_date)}</div>
              <div><strong>Status:</strong> {getStatusBadge(selected.status)}</div>
              <div className="maintenance-description-full-maintenance">
                <strong>Suggestions / instructions:</strong>
                <p>{suggestionText(selected) || 'N/A'}</p>
              </div>
              {selected.description && suggestionText(selected) && selected.description !== suggestionText(selected) ? (
                <div className="maintenance-description-full-maintenance">
                  <strong>Description:</strong>
                  <p>{selected.description}</p>
                </div>
              ) : null}
              {selected.repair_notes ? (
                <div className="maintenance-description-full-maintenance">
                  <strong>What was repaired:</strong>
                  <p>{selected.repair_notes}</p>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {showStatusModal && selected ? (
        <div className="maintenance-modal-overlay-maintenance">
          <div className="maintenance-modal-content-maintenance">
            <div className="maintenance-modal-header-maintenance">
              <h2>Update repair · job #{selected.id}</h2>
              <button type="button" onClick={closeStatus} className="maintenance-modal-close-maintenance">
                ×
              </button>
            </div>
            <form onSubmit={submitStatus} className="maintenance-status-form-maintenance">
              {suggestionText(selected) ? (
                <div className="maintenance-form-group-maintenance">
                  <label>Approved suggestions</label>
                  <p style={{ margin: 0, color: '#334155', whiteSpace: 'pre-wrap' }}>
                    {suggestionText(selected)}
                  </p>
                </div>
              ) : null}
              <div className="maintenance-form-group-maintenance">
                <label>Status *</label>
                <select
                  value={statusForm.status}
                  onChange={(e) => {
                    const next = e.target.value;
                    setStatusForm((prev) => ({
                      ...prev,
                      status: next,
                      completed_date: next === 'c' && !prev.completed_date ? todayYmd() : prev.completed_date,
                    }));
                  }}
                  required
                  className="maintenance-form-input-maintenance"
                >
                  <option value="p">Pending</option>
                  <option value="c">Complete</option>
                  <option value="pc">Partially Complete</option>
                  <option value="z">Cannot Rebuild</option>
                </select>
              </div>
              {(statusForm.status === 'pc' || statusForm.status === 'z') && (
                <div className="maintenance-form-group-maintenance">
                  <label>Status reason *</label>
                  <textarea
                    value={statusForm.status_reason}
                    onChange={(e) => setStatusForm((prev) => ({ ...prev, status_reason: e.target.value }))}
                    required
                    className="maintenance-form-textarea-maintenance"
                    rows="3"
                  />
                </div>
              )}
              {(statusForm.status === 'c' || statusForm.status === 'pc') && (
                <div className="maintenance-form-group-maintenance">
                  <label>What was repaired *</label>
                  <textarea
                    value={statusForm.repair_notes}
                    onChange={(e) => setStatusForm((prev) => ({ ...prev, repair_notes: e.target.value }))}
                    required
                    className="maintenance-form-textarea-maintenance"
                    rows="4"
                    placeholder="Describe what you repaired"
                  />
                </div>
              )}
              {statusForm.status === 'c' && (
                <div className="maintenance-form-group-maintenance">
                  <label>Completed date</label>
                  <div className="workshop-datepicker-wrap">
                    <DatePicker
                      selected={parseYmd(statusForm.completed_date) || parseYmd(todayYmd())}
                      onChange={(date) => setStatusForm((prev) => ({
                        ...prev,
                        completed_date: toYmd(date) || todayYmd(),
                      }))}
                      dateFormat="yyyy-MM-dd"
                      placeholderText="Select date"
                      className="maintenance-form-input-maintenance workshop-datepicker-input"
                      calendarClassName="workshop-datepicker-calendar"
                      popperPlacement="bottom-start"
                      portalId="root"
                      showPopperArrow={false}
                      required
                    />
                    <FaCalendarAlt className="workshop-datepicker-icon" aria-hidden />
                  </div>
                </div>
              )}
              <div className="maintenance-form-actions-maintenance">
                <button type="button" onClick={closeStatus} className="maintenance-button-secondary-maintenance" disabled={statusSaving}>
                  Cancel
                </button>
                <button type="submit" className="maintenance-button-primary-maintenance" disabled={statusSaving} aria-busy={statusSaving}>
                  {statusSaving ? (
                    <>
                      <FaSpinner className="workshop-btn-spinner" aria-hidden />
                      Saving…
                    </>
                  ) : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {showReleaseModal && selected ? (
        <div className="maintenance-modal-overlay-maintenance" onClick={closeRelease} role="presentation">
          <div
            className="maintenance-modal-content-maintenance"
            style={{ maxWidth: 440 }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="workshop-release-title"
          >
            <div className="maintenance-modal-header-maintenance">
              <h2 id="workshop-release-title">
                <FaHandshake style={{ marginRight: 8, verticalAlign: -2 }} />
                Release job #{selected.id}
              </h2>
              <button
                type="button"
                onClick={closeRelease}
                className="maintenance-modal-close-maintenance"
                disabled={releasing}
                aria-label="Close"
              >
                <FaTimes />
              </button>
            </div>
            <form onSubmit={submitRelease} className="maintenance-form-maintenance">
              <p style={{ margin: '0 0 14px', fontSize: 13, color: '#64748b' }}>
                Repair is logged. Hand the asset out of workshop custody.
              </p>
              <div className="maintenance-form-group-maintenance">
                <label htmlFor="floor-released-to">To whom (drone pilot) *</label>
                <select
                  id="floor-released-to"
                  value={releaseForm.released_to}
                  onChange={(e) => setReleaseForm((prev) => ({ ...prev, released_to: e.target.value }))}
                  className="maintenance-form-input-maintenance"
                  required
                  autoFocus
                >
                  <option value="">Select drone pilot…</option>
                  {pilots.map((pilot, index) => {
                    const id = pilot?.id ?? pilot?.pilot_id ?? pilot?.user_id ?? `pilot-${index}`;
                    const name = pilot?.name || pilot?.pilot_name || `Pilot ${id}`;
                    return (
                      <option key={`floor-pilot-${id}-${index}`} value={name}>
                        {name}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div className="maintenance-form-group-maintenance">
                <label>Release date *</label>
                <div className="workshop-datepicker-wrap">
                  <DatePicker
                    selected={parseYmd(releaseForm.released_at) || parseYmd(todayYmd())}
                    onChange={(date) => setReleaseForm((prev) => ({
                      ...prev,
                      released_at: toYmd(date) || todayYmd(),
                    }))}
                    dateFormat="yyyy-MM-dd"
                    placeholderText="Select date"
                    className="maintenance-form-input-maintenance workshop-datepicker-input"
                    calendarClassName="workshop-datepicker-calendar"
                    popperPlacement="bottom-start"
                    portalId="root"
                    showPopperArrow={false}
                    required
                  />
                  <FaCalendarAlt className="workshop-datepicker-icon" aria-hidden />
                </div>
              </div>
              <div className="maintenance-form-group-maintenance">
                <label htmlFor="floor-release-notes">Notes (optional)</label>
                <textarea
                  id="floor-release-notes"
                  value={releaseForm.notes}
                  onChange={(e) => setReleaseForm((prev) => ({ ...prev, notes: e.target.value }))}
                  className="maintenance-form-textarea-maintenance"
                  rows="2"
                  placeholder="Handover notes"
                />
              </div>
              <div className="maintenance-form-actions-maintenance">
                <button type="button" onClick={closeRelease} className="maintenance-button-secondary-maintenance" disabled={releasing}>
                  Cancel
                </button>
                <button type="submit" className="maintenance-button-primary-maintenance" disabled={releasing} aria-busy={releasing}>
                  {releasing ? (
                    <>
                      <FaSpinner className="workshop-btn-spinner" aria-hidden />
                      Releasing…
                    </>
                  ) : 'Confirm release'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
