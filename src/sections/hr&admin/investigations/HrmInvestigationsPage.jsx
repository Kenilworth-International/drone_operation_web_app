import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { HrmPageHeader, HrmSubTabs } from '../shell/HrmShell';
import {
  useGetHrInvestigationsQuery,
  useGetInvestigationPacketQuery,
  useSaveHrAccidentReportMutation,
  useSubmitHrAccidentReportMutation,
  useCreateHrAccidentReportMutation,
  useRejectInvestigationRecommendationMutation,
} from '../../../api/services NodeJs/investigationWorkflowApi';
import { withCurrentWingSearch } from '../../../config/wingRouteGuard';
import { getResourceUrl } from '../../administration/accident-reports/utils/media';
import HrInvestigationReportPrint from './print/HrInvestigationReportPrint';
import WorkshopAccidentReportPrint from './print/WorkshopAccidentReportPrint';
import { useConfirmDialog } from '../../../components/ConfirmDialog';
import './hrmInvestigations.css';

function getUserId() {
  try {
    return JSON.parse(localStorage.getItem('userData') || '{}')?.id || null;
  } catch {
    return null;
  }
}

const PREFLIGHT_CHECKLIST_Q = [
  { key: 'landing_pad_suitable', label: 'Did you check that the landing pad you selected was suitable for the task?' },
  { key: 'landing_pad_clear_6ft', label: 'Was the take-off/landing area free of obstructions within a radius of at least 6 feet?' },
  { key: 'airworthiness_inspected', label: 'Did you physically check that the drone was in working condition before flight?' },
  { key: 'drone_sticks_360', label: 'Did you check that the drone sticks were functioning correctly during the 360° check?' },
  { key: 'control_system_settings', label: 'Did you check that all remote controller settings were in working condition?' },
  { key: 'camera_settings', label: "Did you check that the drone's radar settings were in working condition?" },
  { key: 'terrain_follow', label: 'Was the terrain follow setting active?' },
  { key: 'obstacle_bypass', label: 'Was the obstacle bypass setting active?' },
  { key: 'inflight_check', label: 'Did you carry out an in-flight check?' },
  { key: 'boundary_obstacles', label: 'When mapping, did you remove the boundary obstacles within the area’s boundary?' },
  { key: 'inner_obstacles', label: 'When mapping, did you remove the inner obstacles within the area?' },
  { key: 'lines_buildings', label: 'When mapping, did you physically check for electricity / telephone / TV cables?' },
  { key: 'flight_path_clear', label: 'Was the route from home point to start / return clear of obstacles?' },
];

const EMPTY_HR_FORM = {
  accident_datetime: '',
  location: '',
  drone_model_serial: '',
  pilot_name: '',
  flight_operation_type: '',
  pilot_statement: '',
  immediate_cause_pilot: '',
  checklist: {},
  evidence: {
    photos: false,
    flight_logs: false,
    controller_logs: false,
    video: false,
    pilot_statements: false,
    site_inspection: false,
  },
  damage_assessment: '',
  immediate_actions: {
    flight_stopped: false,
    battery_disconnected: false,
    area_secured: false,
    photos_taken: false,
    reported_supervisor: false,
    sent_to_workshop: false,
    other: '',
  },
  technical_findings: '',
  workshop_officer_name: '',
  primary_cause: '',
  secondary_causes: '',
  preventive_measures: '',
  severity: '',
  management_decision: [],
  ops_director_directions: '',
  ops_director_date: '',
  managing_director_directions: '',
  managing_director_date: '',
  remarks: '',
  total_repair_cost: '',
  company_coverage: '',
  pilot_liability: '',
  payment_method: '',
  annexure_links: '',
};

const EVIDENCE_KEYS = [
  ['photos', 'Photos'],
  ['flight_logs', 'Flight Logs'],
  ['controller_logs', 'Drone Controller Logs'],
  ['video', 'Video Evidence'],
  ['pilot_statements', 'Pilot Statements'],
  ['site_inspection', 'Site Inspection'],
];

const ACTION_KEYS = [
  ['flight_stopped', 'Flight stopped'],
  ['battery_disconnected', 'Battery disconnected'],
  ['area_secured', 'Area secured'],
  ['photos_taken', 'Photos taken'],
  ['reported_supervisor', 'Reported to supervisor'],
  ['sent_to_workshop', 'Drone sent to workshop'],
];

const DECISION_OPTS = [
  'No action required',
  'Pilot warning',
  'Pilot retraining',
  'Suspension from flying',
  'Cost recovery required',
  'Insurance claim initiated',
];

function reportTone(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'submitted' || s === 'completed' || s === 'closed') return 'ok';
  if (s === 'draft' || s === 'in_progress' || s === 'open') return 'warn';
  if (s === 'none' || !s) return 'muted';
  return 'info';
}

function StatusPill({ label, ok, tone }) {
  const resolved = tone || (ok ? 'ok' : 'muted');
  return (
    <span className={`hrm-inv-pill hrm-inv-pill--${resolved}`}>{label}</span>
  );
}

function CasesTab() {
  const navigate = useNavigate();
  const location = useLocation();
  const { data, isLoading, refetch } = useGetHrInvestigationsQuery({});
  const [rejectRec] = useRejectInvestigationRecommendationMutation();
  const [message, setMessage] = useState('');
  const [askConfirm, confirmDialog] = useConfirmDialog();
  const rows = Array.isArray(data) ? data : [];

  const summary = useMemo(() => {
    const open = rows.filter((r) => r.status === 'open' || r.status === 'in_progress').length;
    const workshopReady = rows.filter((r) => r.workshop_report_status === 'submitted').length;
    const inquiryDraft = rows.filter((r) => (r.hr_report_status || 'none') === 'draft').length;
    return {
      total: rows.length,
      open,
      workshopReady,
      inquiryDraft,
    };
  }, [rows]);

  const go = (pathWithOptionalQuery) => {
    const [pathname, extraQuery = ''] = String(pathWithOptionalQuery || '').split('?');
    const base = withCurrentWingSearch(pathname, location.search, location.pathname);
    const params = new URLSearchParams(base.search || '');
    new URLSearchParams(extraQuery).forEach((value, key) => {
      params.set(key, value);
    });
    const search = params.toString();
    navigate(search ? { pathname: base.pathname || pathname, search: `?${search}` } : { pathname: base.pathname || pathname });
  };

  const handleClose = async (row) => {
    if (!row.recommendation_id) return;
    const ok = await askConfirm({
      title: 'Close investigation case',
      message: 'Close this investigation case?',
      confirmLabel: 'Close case',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await rejectRec({
        id: row.recommendation_id,
        rejected_by: getUserId(),
        reject_notes: 'Closed from investigation hub',
      }).unwrap();
      setMessage('Case closed.');
      refetch();
    } catch (err) {
      setMessage(err?.data?.message || err?.message || 'Could not close case.');
    }
  };

  return (
    <div className="hrm-inv-body">
      <div className="hrm-inv-summary" aria-label="Case summary">
        <div className="hrm-inv-stat">
          <span className="hrm-inv-stat-label">Cases</span>
          <span className="hrm-inv-stat-value">{summary.total}</span>
        </div>
        <div className="hrm-inv-stat">
          <span className="hrm-inv-stat-label">Open</span>
          <span className="hrm-inv-stat-value">{summary.open}</span>
        </div>
        <div className="hrm-inv-stat">
          <span className="hrm-inv-stat-label">Workshop submitted</span>
          <span className="hrm-inv-stat-value">{summary.workshopReady}</span>
        </div>
        <div className="hrm-inv-stat">
          <span className="hrm-inv-stat-label">Inquiry drafts</span>
          <span className="hrm-inv-stat-value">{summary.inquiryDraft}</span>
        </div>
      </div>

      {message ? <div className="hrm-inv-msg">{message}</div> : null}

      <div className="hrm-inv-panel">
        <div className="hrm-inv-panel-head">
          <div>
            <h3>Investigation cases</h3>
            <p>Open a case to review Workshop Doc A and complete Inquiry Doc B.</p>
          </div>
        </div>
        <div className="hrm-inv-table-wrap">
          <table className="hrm-inv-table">
            <thead>
              <tr>
                <th>Case</th>
                <th>Incident</th>
                <th>Pilot</th>
                <th>Workshop</th>
                <th>Inquiry</th>
                <th>Case status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan="7" className="hrm-inv-loading">Loading cases…</td>
                </tr>
              ) : rows.length ? (
                rows.map((r) => (
                  <tr key={r.id}>
                    <td className="hrm-inv-id">#{r.id}</td>
                    <td>#{r.incident_id}</td>
                    <td className="hrm-inv-pilot">{r.incident_pilot_name || '—'}</td>
                    <td>
                      <StatusPill
                        label={r.workshop_report_status || 'none'}
                        tone={reportTone(r.workshop_report_status || 'none')}
                      />
                    </td>
                    <td>
                      <StatusPill
                        label={r.hr_report_status || 'none'}
                        tone={reportTone(r.hr_report_status || 'none')}
                      />
                    </td>
                    <td>
                      <StatusPill
                        label={r.status || '—'}
                        tone={reportTone(r.status)}
                      />
                    </td>
                    <td>
                      <div className="hrm-inv-actions">
                        <button
                          type="button"
                          className="hrm-inv-btn"
                          onClick={() => go(`/home/hrm/investigations/${r.id}`)}
                        >
                          Open case
                        </button>
                        {r.status === 'open' || r.status === 'in_progress' ? (
                          <button
                            type="button"
                            className="hrm-inv-btn hrm-inv-btn--danger"
                            onClick={() => handleClose(r)}
                          >
                            Close
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="7" className="hrm-inv-empty">
                    <strong>No investigation cases yet</strong>
                    Fleet recommend on an incident opens a case automatically.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      {confirmDialog}
    </div>
  );
}

export function HrmInvestigationsPage() {
  return (
    <div className="hrm-inv-page">
      <HrmPageHeader
        title="Accident Investigations"
        hint="Technicians complete Workshop Doc A on Workshop; HR views it here and finalizes Inquiry Doc B after workshop submit."
        wingLabel="HRM"
      />
      <CasesTab />
    </div>
  );
}

function applyHrForm(fd = {}) {
  return {
    ...EMPTY_HR_FORM,
    ...fd,
    checklist: { ...EMPTY_HR_FORM.checklist, ...(fd.checklist || {}) },
    evidence: { ...EMPTY_HR_FORM.evidence, ...(fd.evidence || {}) },
    immediate_actions: { ...EMPTY_HR_FORM.immediate_actions, ...(fd.immediate_actions || {}) },
    management_decision: fd.management_decision || [],
  };
}

export function HrmInvestigationDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { data: packet, isLoading, isError, error, refetch } = useGetInvestigationPacketQuery(id, { skip: !id });
  const go = (pathWithOptionalQuery) => {
    const [pathname, extraQuery = ''] = String(pathWithOptionalQuery || '').split('?');
    const base = withCurrentWingSearch(pathname, location.search, location.pathname);
    const params = new URLSearchParams(base.search || '');
    new URLSearchParams(extraQuery).forEach((value, key) => {
      params.set(key, value);
    });
    const search = params.toString();
    navigate(search ? { pathname: base.pathname || pathname, search: `?${search}` } : { pathname: base.pathname || pathname });
  };
  const [createHrReport] = useCreateHrAccidentReportMutation();
  const [saveHrReport, { isLoading: saving }] = useSaveHrAccidentReportMutation();
  const [submitHrReport, { isLoading: submitting }] = useSubmitHrAccidentReportMutation();

  const [tab, setTab] = useState('overview');
  const [form, setForm] = useState(EMPTY_HR_FORM);
  const [message, setMessage] = useState('');
  const [reportId, setReportId] = useState(null);
  const [bootstrapped, setBootstrapped] = useState(false);
  const [showHrPrint, setShowHrPrint] = useState(false);
  const [showWarPrint, setShowWarPrint] = useState(false);

  const investigation = packet?.investigation;
  const incident = packet?.incident;
  const workshop = packet?.workshop_report;
  const hrReport = packet?.hr_report;
  const technician = packet?.technician;
  const maintenance = packet?.maintenance;
  const workshopSubmitted = workshop?.status === 'submitted';
  const inquirySubmitted = hrReport?.status === 'submitted';

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!id || bootstrapped || isLoading) return;
      try {
        if (hrReport?.id) {
          if (!cancelled) {
            setReportId(hrReport.id);
            setForm(applyHrForm(hrReport.form_data));
            setBootstrapped(true);
          }
          return;
        }
        const created = await createHrReport({
          hr_investigation_id: Number(id),
          created_by: getUserId(),
        }).unwrap();
        if (!cancelled) {
          setReportId(created.id);
          setForm(applyHrForm(created.form_data));
          setBootstrapped(true);
          refetch();
        }
      } catch (err) {
        if (!cancelled) {
          setMessage(err?.data?.message || err?.message || 'Could not load inquiry report.');
          setBootstrapped(true);
        }
      }
    })();
    return () => { cancelled = true; };
  }, [id, hrReport, createHrReport, bootstrapped, refetch, isLoading]);

  const setField = (key, value) => setForm((p) => ({ ...p, [key]: value }));

  const handleTabChange = async (next) => {
    setTab(next);
    if (next === 'inquiry' && !inquirySubmitted) {
      const result = await refetch();
      const latest = result?.data?.hr_report;
      if (latest?.id && latest.status === 'draft') {
        setReportId(latest.id);
        setForm(applyHrForm(latest.form_data));
      }
    }
  };

  const handleSave = async () => {
    if (!reportId) return;
    try {
      await saveHrReport({ id: reportId, form_data: form }).unwrap();
      setMessage('Inquiry draft saved.');
      refetch();
    } catch (err) {
      setMessage(err?.data?.message || err?.message || 'Save failed.');
    }
  };

  const handleSubmit = async () => {
    if (!reportId) return;
    if (!workshopSubmitted) {
      setMessage('Workshop accident report must be submitted before finalizing the inquiry.');
      return;
    }
    try {
      await submitHrReport({ id: reportId, submitted_by: getUserId(), form_data: form }).unwrap();
      setMessage('Inquiry report submitted. Case completed.');
      refetch();
    } catch (err) {
      setMessage(err?.data?.message || err?.message || 'Submit failed.');
    }
  };

  const warForm = useMemo(() => {
    const fd = workshop?.form_data;
    return fd && typeof fd === 'object' ? fd : {};
  }, [workshop]);

  if (isLoading && !packet) {
    return <div className="hrm-inv-page">Loading investigation case…</div>;
  }
  if (isError) {
    return (
      <div className="hrm-inv-page">
        <p>Could not load investigation case.</p>
        <p className="hrm-inv-muted">{error?.data?.message || error?.error || error?.message || 'Request failed'}</p>
        <button type="button" className="hrm-inv-btn" onClick={() => go('/home/hrm/investigations')}>
          Back to cases
        </button>
      </div>
    );
  }
  if (!investigation && !isLoading) {
    return (
      <div className="hrm-inv-page">
        <p>Investigation not found.</p>
        <button type="button" className="hrm-inv-btn" onClick={() => go('/home/hrm/investigations')}>
          Back to cases
        </button>
      </div>
    );
  }

  return (
    <div className="hrm-inv-page">
      <HrmPageHeader
        title={`Investigation #${id}`}
        hint={`Incident #${investigation?.incident_id || '—'} · Case ${investigation?.status || ''}`}
        wingLabel="HRM"
        actions={(
          <>
            <button type="button" className="hrm-inv-btn hrm-inv-btn--ghost" onClick={() => go('/home/hrm/investigations')}>
              Back
            </button>
            {tab === 'inquiry' && !inquirySubmitted ? (
              <>
                <button type="button" className="hrm-inv-btn hrm-inv-btn--ghost" onClick={handleSave} disabled={saving}>
                  {saving ? 'Saving…' : 'Save draft'}
                </button>
                <button
                  type="button"
                  className="hrm-inv-btn"
                  onClick={handleSubmit}
                  disabled={submitting || !workshopSubmitted}
                  title={!workshopSubmitted ? 'Workshop report must be submitted first' : 'Submit inquiry'}
                >
                  {submitting ? 'Submitting…' : 'Submit inquiry'}
                </button>
              </>
            ) : null}
            {tab === 'inquiry' ? (
              <button type="button" className="hrm-inv-btn hrm-inv-btn--ghost" onClick={() => setShowHrPrint(true)}>
                Print / PDF
              </button>
            ) : null}
            {tab === 'workshop' && workshop ? (
              <button type="button" className="hrm-inv-btn hrm-inv-btn--ghost" onClick={() => setShowWarPrint(true)}>
                Print / PDF
              </button>
            ) : null}
          </>
        )}
      />

      <div className="hrm-inv-status-row">
        <StatusPill
          label={`Case: ${investigation?.status || '—'}`}
          tone={reportTone(investigation?.status)}
        />
        <StatusPill
          label={`Workshop: ${workshop?.status || 'none'}`}
          tone={reportTone(workshop?.status || 'none')}
        />
        <StatusPill
          label={`Inquiry: ${hrReport?.status || 'none'}`}
          tone={reportTone(hrReport?.status || 'none')}
        />
      </div>

      {message ? (
        <div className="hrm-inv-body" style={{ marginBottom: 0 }}>
          <div className="hrm-inv-msg">{message}</div>
        </div>
      ) : null}

      <HrmSubTabs
        tabs={[
          { key: 'overview', label: 'Overview' },
          { key: 'workshop', label: 'Workshop report' },
          { key: 'inquiry', label: 'Inquiry report' },
        ]}
        active={tab}
        onChange={handleTabChange}
      />

      {tab === 'overview' ? (
        <div className="hrm-inv-form">
          <h3>Incident</h3>
          <div className="hrm-inv-grid">
            <label>
              <span>Pilot</span>
              <input disabled value={incident?.pilot_name || investigation?.incident_pilot_name || '—'} />
            </label>
            <label>
              <span>Estate</span>
              <input disabled value={incident?.estate_name || investigation?.incident_estate_name || '—'} />
            </label>
            <label>
              <span>Date / time</span>
              <input
                disabled
                value={[
                  incident?.date ? String(incident.date).split('T')[0] : investigation?.incident_date,
                  incident?.time != null ? String(incident.time).slice(0, 5) : investigation?.incident_time,
                ].filter(Boolean).join(' ') || '—'}
              />
            </label>
            <label>
              <span>Serial / equipment</span>
              <input
                disabled
                value={
                  incident?.device_serial
                  || investigation?.incident_device_serial
                  || '—'
                }
              />
            </label>
            <label>
              <span>Assigned technician</span>
              <input
                disabled
                value={
                  technician?.name
                  || maintenance?.technician_name
                  || '—'
                }
              />
            </label>
            <label>
              <span>Maintenance job</span>
              <input
                disabled
                value={
                  technician?.maintenance_id || maintenance?.id
                    ? `#${technician?.maintenance_id || maintenance?.id}${
                      (technician?.job_status || maintenance?.status)
                        ? ` · ${technician?.job_status || maintenance?.status}`
                        : ''
                    }`
                    : '—'
                }
              />
            </label>
          </div>

          <h3>Attachments from incident</h3>
          <div className="hrm-inv-media">
            {(incident?.image_1_url || incident?.image_1) ? (
              <a href={getResourceUrl(incident.image_1_url || incident.image_1)} target="_blank" rel="noreferrer">Image 1</a>
            ) : null}
            {(incident?.image_2_url || incident?.image_2) ? (
              <a href={getResourceUrl(incident.image_2_url || incident.image_2)} target="_blank" rel="noreferrer">Image 2</a>
            ) : null}
            {(incident?.video_1_url || incident?.video_1) ? (
              <a href={getResourceUrl(incident.video_1_url || incident.video_1, 'ACCIDENT_VIDEO')} target="_blank" rel="noreferrer">Video</a>
            ) : null}
            {!(incident?.image_1 || incident?.image_1_url || incident?.image_2 || incident?.image_2_url || incident?.video_1 || incident?.video_1_url) ? (
              <span className="hrm-inv-muted">No media on incident</span>
            ) : null}
          </div>
        </div>
      ) : null}

      {tab === 'workshop' ? (
        <div className="hrm-inv-form">
          <div className="hrm-inv-msg hrm-inv-msg--warn">
            Workshop Doc A is filled by the assigned technician on{' '}
            <strong>Workshop</strong> (Fleet Management). HR can view here only — not create or edit.
          </div>
          {!workshop ? (
            <p className="hrm-inv-muted">
              No workshop report yet. After Fleet approves and assigns a technician, they complete it from Workshop.
            </p>
          ) : (
            <>
              <p>
                Status{' '}
                <StatusPill label={workshop.status} ok={workshopSubmitted} />
                {!workshopSubmitted ? (
                  <span className="hrm-inv-muted"> — awaiting technician submit</span>
                ) : null}
              </p>
              <div className="hrm-inv-grid" style={{ marginBottom: '0.85rem' }}>
                <label>
                  <span>Assigned technician</span>
                  <input disabled value={technician?.name || maintenance?.technician_name || '—'} />
                </label>
                <label>
                  <span>Maintenance job</span>
                  <input
                    disabled
                    value={
                      technician?.maintenance_id || maintenance?.id
                        ? `#${technician?.maintenance_id || maintenance?.id}${
                          (technician?.job_status || maintenance?.status)
                            ? ` · ${technician?.job_status || maintenance?.status}`
                            : ''
                        }`
                        : '—'
                    }
                  />
                </label>
              </div>
              <div className="hrm-inv-actions" style={{ marginBottom: '1rem' }}>
                <button
                  type="button"
                  className="hrm-inv-btn hrm-inv-btn--ghost"
                  onClick={() => go(`/home/workshop-accident-report/${workshop.id}?view=1`)}
                >
                  View full form (read-only)
                </button>
                <button type="button" className="hrm-inv-btn hrm-inv-btn--ghost" onClick={() => setShowWarPrint(true)}>
                  Print / PDF
                </button>
              </div>
              <div className="hrm-inv-grid">
                <label>
                  <span>Pilot</span>
                  <input disabled value={warForm.pilot_full_name || ''} />
                </label>
                <label>
                  <span>Serial</span>
                  <input disabled value={warForm.aircraft_serial || ''} />
                </label>
                <label>
                  <span>Place</span>
                  <input disabled value={warForm.accident_place || ''} />
                </label>
                <label>
                  <span>Date/time</span>
                  <input disabled value={warForm.accident_datetime || ''} />
                </label>
              </div>
              <label className="hrm-inv-full">
                <span>Pilot statement</span>
                <textarea disabled rows={4} value={warForm.pilot_description || ''} />
              </label>
              <label className="hrm-inv-full">
                <span>Cause (workshop)</span>
                <textarea disabled rows={3} value={warForm.accident_cause || ''} />
              </label>
              <h3>Damaged items</h3>
              <ul className="hrm-inv-list">
                {(workshop.damaged_items || []).filter((d) => d?.damaged_item).map((d, i) => (
                  <li key={`d-${i}`}>
                    {d.damaged_item}
                    {d.quantity != null ? ` × ${d.quantity}` : ''}
                    {d.item_value != null && d.item_value !== '' ? ` — Rs. ${d.item_value}` : ''}
                  </li>
                ))}
                {!(workshop.damaged_items || []).some((d) => d?.damaged_item) ? (
                  <li>No items listed yet</li>
                ) : null}
              </ul>
            </>
          )}
        </div>
      ) : null}

      {tab === 'inquiry' ? (
        <div className="hrm-inv-form">
          {!workshopSubmitted && !inquirySubmitted ? (
            <div className="hrm-inv-msg hrm-inv-msg--warn">
              You can draft the inquiry now. Final submit unlocks after the workshop accident report is submitted.
            </div>
          ) : null}

          <h3>1. Accident information</h3>
          <div className="hrm-inv-grid">
            {[
              ['accident_datetime', 'Accident date & time'],
              ['location', 'Location (GPS / Estate / Site)'],
              ['drone_model_serial', 'Drone model / serial'],
              ['pilot_name', 'Pilot / operator'],
              ['flight_operation_type', 'Flight operation type'],
            ].map(([k, label]) => (
              <label key={k}>
                <span>{label}</span>
                <input disabled={inquirySubmitted} value={form[k] || ''} onChange={(e) => setField(k, e.target.value)} />
              </label>
            ))}
          </div>

          <h3>2. Pilot incident statement</h3>
          <label className="hrm-inv-full">
            <span>Detailed description</span>
            <textarea disabled={inquirySubmitted} rows={5} value={form.pilot_statement || ''} onChange={(e) => setField('pilot_statement', e.target.value)} />
          </label>
          <label className="hrm-inv-full">
            <span>Immediate cause / what happened (pilot opinion)</span>
            <textarea disabled={inquirySubmitted} rows={3} value={form.immediate_cause_pilot || ''} onChange={(e) => setField('immediate_cause_pilot', e.target.value)} />
          </label>

          <h3>3. Pre-flight checklist</h3>
          <p className="hrm-inv-hint">
            Answer Yes / No for each item. This stays on the HR inquiry (not workshop).
          </p>
          <div className="hrm-inv-checklist">
            {PREFLIGHT_CHECKLIST_Q.map((q, idx) => {
              const value = (form.checklist && form.checklist[q.key]) || '';
              const setYn = (next) => {
                if (inquirySubmitted) return;
                setForm((p) => ({
                  ...p,
                  checklist: { ...(p.checklist || {}), [q.key]: next },
                }));
              };
              return (
                <div key={q.key} className="hrm-inv-check-row">
                  <p className="hrm-inv-check-q">
                    <span className="hrm-inv-check-num">{idx + 1}</span>
                    {q.label}
                  </p>
                  <div className="hrm-inv-yn" role="group" aria-label={`Answer for question ${idx + 1}`}>
                    <button
                      type="button"
                      disabled={inquirySubmitted}
                      className={`hrm-inv-yn-btn${value === 'yes' ? ' hrm-inv-yn-btn--yes' : ''}`}
                      onClick={() => setYn(value === 'yes' ? '' : 'yes')}
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      disabled={inquirySubmitted}
                      className={`hrm-inv-yn-btn${value === 'no' ? ' hrm-inv-yn-btn--no' : ''}`}
                      onClick={() => setYn(value === 'no' ? '' : 'no')}
                    >
                      No
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <h3>4. Evidence reviewed</h3>
          <div className="hrm-inv-checks">
            {EVIDENCE_KEYS.map(([k, label]) => (
              <label key={k}>
                <input
                  type="checkbox"
                  disabled={inquirySubmitted}
                  checked={Boolean(form.evidence?.[k])}
                  onChange={(e) => setForm((p) => ({
                    ...p,
                    evidence: { ...p.evidence, [k]: e.target.checked },
                  }))}
                />
                {label}
              </label>
            ))}
          </div>

          <h3>5. Damage assessment</h3>
          <label className="hrm-inv-full">
            <span>Notes / refer repair quotation</span>
            <textarea disabled={inquirySubmitted} rows={3} value={form.damage_assessment || ''} onChange={(e) => setField('damage_assessment', e.target.value)} />
          </label>

          <h3>6. Immediate actions taken</h3>
          <div className="hrm-inv-checks">
            {ACTION_KEYS.map(([k, label]) => (
              <label key={k}>
                <input
                  type="checkbox"
                  disabled={inquirySubmitted}
                  checked={Boolean(form.immediate_actions?.[k])}
                  onChange={(e) => setForm((p) => ({
                    ...p,
                    immediate_actions: { ...p.immediate_actions, [k]: e.target.checked },
                  }))}
                />
                {label}
              </label>
            ))}
          </div>
          <label className="hrm-inv-full">
            <span>Other</span>
            <input
              disabled={inquirySubmitted}
              value={form.immediate_actions?.other || ''}
              onChange={(e) => setForm((p) => ({
                ...p,
                immediate_actions: { ...p.immediate_actions, other: e.target.value },
              }))}
            />
          </label>

          <h3>7. Technical inspection findings</h3>
          <label className="hrm-inv-full">
            <span>Findings</span>
            <select disabled={inquirySubmitted} value={form.technical_findings || ''} onChange={(e) => setField('technical_findings', e.target.value)}>
              <option value="">—</option>
              <option value="no_mechanical">No mechanical fault detected</option>
              <option value="possible_hardware">Possible hardware fault</option>
              <option value="confirmed_hardware">Confirmed hardware fault</option>
            </select>
          </label>
          <label>
            <span>Workshop officer</span>
            <input disabled={inquirySubmitted} value={form.workshop_officer_name || ''} onChange={(e) => setField('workshop_officer_name', e.target.value)} />
          </label>

          <h3>8. Root cause analysis</h3>
          <div className="hrm-inv-grid">
            <label>
              <span>Primary cause</span>
              <input disabled={inquirySubmitted} value={form.primary_cause || ''} onChange={(e) => setField('primary_cause', e.target.value)} />
            </label>
            <label>
              <span>Secondary causes</span>
              <input disabled={inquirySubmitted} value={form.secondary_causes || ''} onChange={(e) => setField('secondary_causes', e.target.value)} />
            </label>
          </div>
          <label className="hrm-inv-full">
            <span>Preventive measures</span>
            <textarea disabled={inquirySubmitted} rows={3} value={form.preventive_measures || ''} onChange={(e) => setField('preventive_measures', e.target.value)} />
          </label>

          <h3>9. Accident severity</h3>
          <select disabled={inquirySubmitted} value={form.severity || ''} onChange={(e) => setField('severity', e.target.value)}>
            <option value="">—</option>
            <option value="minor">Minor</option>
            <option value="major">Major</option>
            <option value="total_loss">Total Loss</option>
          </select>

          <h3>10. Management decision</h3>
          <div className="hrm-inv-checks">
            {DECISION_OPTS.map((opt) => (
              <label key={opt}>
                <input
                  type="checkbox"
                  disabled={inquirySubmitted}
                  checked={(form.management_decision || []).includes(opt)}
                  onChange={(e) => {
                    const cur = form.management_decision || [];
                    setField(
                      'management_decision',
                      e.target.checked ? [...cur, opt] : cur.filter((x) => x !== opt)
                    );
                  }}
                />
                {opt}
              </label>
            ))}
          </div>

          <h3>10b. Operations / Managing Director directions</h3>
          <p className="hrm-inv-hint">
            Inquiry outcome directions from Ops Director and Managing Director (not workshop).
          </p>
          <label className="hrm-inv-full">
            <span>Directions of the Operations Director</span>
            <textarea
              disabled={inquirySubmitted}
              rows={3}
              value={form.ops_director_directions || ''}
              onChange={(e) => setField('ops_director_directions', e.target.value)}
            />
          </label>
          <label className="hrm-inv-full">
            <span>Operations Director date</span>
            <input
              type="date"
              disabled={inquirySubmitted}
              value={form.ops_director_date || ''}
              onChange={(e) => setField('ops_director_date', e.target.value)}
            />
          </label>
          <label className="hrm-inv-full">
            <span>Directions of the Managing Director</span>
            <textarea
              disabled={inquirySubmitted}
              rows={3}
              value={form.managing_director_directions || ''}
              onChange={(e) => setField('managing_director_directions', e.target.value)}
            />
          </label>
          <label className="hrm-inv-full">
            <span>Managing Director date</span>
            <input
              type="date"
              disabled={inquirySubmitted}
              value={form.managing_director_date || ''}
              onChange={(e) => setField('managing_director_date', e.target.value)}
            />
          </label>

          <h3>11. Remarks</h3>
          <label className="hrm-inv-full">
            <textarea disabled={inquirySubmitted} rows={3} value={form.remarks || ''} onChange={(e) => setField('remarks', e.target.value)} />
          </label>

          <h3>12. Cost recovery</h3>
          <div className="hrm-inv-grid">
            {[
              ['total_repair_cost', 'Total repair cost'],
              ['company_coverage', 'Company coverage'],
              ['pilot_liability', 'Pilot liability'],
              ['payment_method', 'Payment method'],
            ].map(([k, label]) => (
              <label key={k}>
                <span>{label}</span>
                <input disabled={inquirySubmitted} value={form[k] || ''} onChange={(e) => setField(k, e.target.value)} />
              </label>
            ))}
          </div>

          <h3>13. Annexures</h3>
          <label className="hrm-inv-full">
            <span>Links / references (Drive, quotation, etc.)</span>
            <textarea disabled={inquirySubmitted} rows={3} value={form.annexure_links || ''} onChange={(e) => setField('annexure_links', e.target.value)} />
          </label>
        </div>
      ) : null}

      {showHrPrint ? (
        <HrInvestigationReportPrint
          form={form}
          meta={{
            investigationId: id,
            incidentId: investigation?.incident_id,
            reportId,
            draft: !inquirySubmitted,
            status: hrReport?.status,
          }}
          onClose={() => setShowHrPrint(false)}
        />
      ) : null}

      {showWarPrint && workshop ? (
        <WorkshopAccidentReportPrint
          form={warForm}
          damagedItems={workshop.damaged_items || []}
          meta={{
            incidentId: investigation?.incident_id,
            reportId: workshop.id,
            draft: !workshopSubmitted,
            status: workshop.status,
          }}
          onClose={() => setShowWarPrint(false)}
        />
      ) : null}
    </div>
  );
}

export default HrmInvestigationsPage;
