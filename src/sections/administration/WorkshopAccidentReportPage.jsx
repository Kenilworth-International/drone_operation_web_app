import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { FaSpinner } from 'react-icons/fa';
import {
  useGetWorkshopAccidentReportByIdQuery,
  useSaveWorkshopAccidentReportMutation,
  useSubmitWorkshopAccidentReportMutation,
} from '../../api/services NodeJs/investigationWorkflowApi';
import { useSubmitWorkshopEstimateMutation } from '../../api/services NodeJs/workshopEstimateApprovalsApi';
import { withCurrentWingSearch } from '../../config/wingRouteGuard';
import { getResourceUrl } from './accident-reports/utils/media';
import WorkshopAccidentReportPrint from '../hr&admin/investigations/print/WorkshopAccidentReportPrint';
import '../../styles/maintenance.css';
import './workshopAccidentReport.css';

const YES_NO = [
  { value: '', label: '—' },
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
];

const EMPTY_FORM = {
  pilot_full_name: '',
  licence_number: '',
  aircraft_type: '',
  aircraft_registration: '',
  aircraft_serial: '',
  accident_datetime: '',
  accident_place: '',
  persons_injured: '',
  injury_occurred: '',
  property_damaged: '',
  investigating_officer_cert: '',
  accident_cause: '',
  recommended_action_against_pilot: '',
  investigating_officer_date: '',
  practical_check_done: '',
  practical_check_notes: '',
  practical_check_date: '',
  technical_officer_date: '',
  estate_work_affected: '',
  pilot_liable_name: '',
};

function todayYmd() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getUserId() {
  try {
    return JSON.parse(localStorage.getItem('userData') || '{}')?.id || null;
  } catch {
    return null;
  }
}

function formatIncidentWhen(incident) {
  if (!incident) return '—';
  const date = incident.date ? String(incident.date).split('T')[0] : '';
  const time = incident.time != null ? String(incident.time).slice(0, 5) : '';
  return [date, time].filter(Boolean).join(' · ') || '—';
}

function IncidentSnapshot({ incident }) {
  if (!incident) {
    return (
      <div className="war-incident-snapshot war-incident-snapshot--empty">
        No pilot incident record linked to this report.
      </div>
    );
  }

  const media = [
    incident.image_1_url || incident.image_1,
    incident.image_2_url || incident.image_2,
  ].filter(Boolean);
  const voices = [
    incident.voice_note_1_url || incident.voice_note_1,
    incident.voice_note_2_url || incident.voice_note_2,
  ].filter(Boolean);
  const video = incident.video_1_url || incident.video_1;

  return (
    <div className="war-incident-snapshot">
      <div className="war-incident-snapshot__head">
        <h2>Pilot-submitted incident</h2>
        <p>Read-only — what the pilot filed. Workshop verifies details and records inspection / loss below.</p>
      </div>
      <div className="war-incident-snapshot__grid">
        <div><span>Incident</span><strong>#{incident.id}</strong></div>
        <div><span>Pilot</span><strong>{incident.pilot_name || '—'}</strong></div>
        <div><span>When</span><strong>{formatIncidentWhen(incident)}</strong></div>
        <div><span>Estate</span><strong>{incident.estate_name || '—'}</strong></div>
        <div><span>Type</span><strong>{incident.incident_type_name || incident.type || '—'}</strong></div>
        <div><span>Equipment</span><strong>{incident.equipment_type_name || '—'}</strong></div>
        <div><span>Serial</span><strong>{incident.device_serial || '—'}</strong></div>
        <div><span>Task</span><strong>{incident.task != null ? `#${incident.task}` : '—'}</strong></div>
      </div>
      {incident.investigation_notes ? (
        <div className="war-incident-snapshot__notes">
          <span>Pilot notes (from incident)</span>
          <p>{incident.investigation_notes}</p>
        </div>
      ) : null}
      {(media.length || voices.length || video) ? (
        <div className="war-incident-snapshot__media">
          {media.map((url, i) => (
            <a key={`img-${i}`} href={getResourceUrl(url)} target="_blank" rel="noreferrer">
              Photo {i + 1}
            </a>
          ))}
          {voices.map((url, i) => (
            <a key={`v-${i}`} href={getResourceUrl(url, 'ACCIDENT_VOICE')} target="_blank" rel="noreferrer">
              Voice {i + 1}
            </a>
          ))}
          {video ? (
            <a href={getResourceUrl(video, 'ACCIDENT_VIDEO')} target="_blank" rel="noreferrer">
              Screen video
            </a>
          ) : null}
        </div>
      ) : (
        <p className="war-incident-snapshot__muted">No media attached on the pilot report.</p>
      )}
    </div>
  );
}

export default function WorkshopAccidentReportPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { data: report, isLoading, refetch } = useGetWorkshopAccidentReportByIdQuery(id, { skip: !id });
  const [saveReport, { isLoading: saving }] = useSaveWorkshopAccidentReportMutation();
  const [submitReport, { isLoading: submitting }] = useSubmitWorkshopAccidentReportMutation();
  const [submitEstimate, { isLoading: submittingEstimate }] = useSubmitWorkshopEstimateMutation();

  const [section, setSection] = useState(1);
  const [form, setForm] = useState(EMPTY_FORM);
  const [damagedItems, setDamagedItems] = useState([{ damaged_item: '', quantity: 1, item_value: '', remarks: '', recommended_action: '' }]);
  const [message, setMessage] = useState('');
  const [showPrint, setShowPrint] = useState(false);

  const viewOnly = new URLSearchParams(location.search).get('view') === '1';
  const submitted = report?.status === 'submitted';
  const readOnly = viewOnly || submitted;
  const workshopPhase = String(report?.workshop_phase || '').toLowerCase();
  const estimateApproved = workshopPhase === 'repair' || workshopPhase === 'done';
  const awaitingEstimateApproval = workshopPhase === 'awaiting_approval';

  useEffect(() => {
    if (!report) return;
    const fd = report.form_data && typeof report.form_data === 'object' ? report.form_data : {};
    setForm({
      ...EMPTY_FORM,
      ...fd,
      technical_officer_date: fd.technical_officer_date || todayYmd(),
      practical_check_date: fd.practical_check_date || todayYmd(),
    });
    if (Array.isArray(report.damaged_items) && report.damaged_items.length) {
      setDamagedItems(report.damaged_items.map((d) => ({
        damaged_item: d.damaged_item || '',
        quantity: d.quantity ?? 1,
        item_value: d.item_value ?? '',
        remarks: d.remarks || '',
        recommended_action: d.recommended_action || '',
      })));
    }
  }, [report]);

  useEffect(() => {
    if (!estimateApproved && section === 4) {
      setSection(3);
    }
  }, [estimateApproved, section]);

  const setField = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  const buildPayload = () => ({
    form_data: form,
    damaged_items: damagedItems.filter((d) => String(d.damaged_item || '').trim()),
  });

  const handleSave = async () => {
    try {
      await saveReport({ id, ...buildPayload() }).unwrap();
      setMessage('Draft saved.');
      refetch();
    } catch (err) {
      setMessage(err?.data?.message || err?.message || 'Save failed.');
    }
  };

  const handleSubmitEstimate = async () => {
    const userId = getUserId();
    if (!userId) {
      setMessage('Please sign in again.');
      return;
    }
    const maintenanceId = report?.maintenance_id;
    if (!maintenanceId) {
      setMessage('No maintenance job linked — cannot submit estimate.');
      return;
    }
    try {
      await saveReport({ id, ...buildPayload() }).unwrap();
      await submitEstimate({
        maintenance_id: Number(maintenanceId),
        workshop_report_id: Number(id),
        submitted_by: userId,
      }).unwrap();
      setMessage('Estimate submitted for Fleet approval. Repair unlocks after approval.');
      setSection(3);
      refetch();
    } catch (err) {
      setMessage(err?.data?.message || err?.message || 'Estimate submit failed.');
    }
  };

  const handleSubmit = async () => {
    const userId = getUserId();
    if (!userId) {
      setMessage('Please sign in again.');
      return;
    }
    if (!estimateApproved) {
      setMessage('Practical check is available only after the estimate is approved by Fleet.');
      setSection(3);
      return;
    }
    if (form.practical_check_done !== 'yes') {
      setMessage('Mark practical check as completed (Yes) before submit.');
      setSection(4);
      return;
    }
    try {
      await submitReport({ id, submitted_by: userId, ...buildPayload() }).unwrap();
      setMessage('Report submitted. HR continues pre-flight checklist and drone investigation on the inquiry.');
      refetch();
    } catch (err) {
      setMessage(err?.data?.message || err?.message || 'Submit failed.');
    }
  };

  const sections = useMemo(() => {
    const base = [
      { n: 1, title: '1 · Verify pilot & aircraft' },
      { n: 2, title: '2 · Inspection & parts' },
      { n: 3, title: '3 · Loss, value & directions' },
    ];
    if (estimateApproved) {
      base.push({ n: 4, title: '4 · Practical check' });
    }
    return base;
  }, [estimateApproved]);

  if (isLoading) {
    return <div className="maintenance-container-maintenance">Loading workshop accident report…</div>;
  }
  if (!report) {
    return <div className="maintenance-container-maintenance">Report not found.</div>;
  }

  return (
    <div className="maintenance-container-maintenance war-page">
      <div className="maint-page-header">
        <div>
          <h1>Drone Accident Report</h1>
          <p className="maint-page-subtitle">
            Workshop collection for incident #{report.incident_id}
            {submitted ? ' · Submitted' : ' · Draft'}
            {viewOnly ? ' · View only' : ''}
            {' — '}
            Pre-flight checklist and drone investigation are completed in HR.
          </p>
        </div>
        <div className="maint-page-actions">
          <button
            type="button"
            className="maintenance-button-secondary-maintenance"
            onClick={() => {
              const base = withCurrentWingSearch('/home/workshop', location.search, location.pathname);
              const params = new URLSearchParams(base.search || '');
              params.set('tab', 'incidents');
              navigate({ pathname: base.pathname || '/home/workshop', search: `?${params.toString()}` });
            }}
          >
            Back to Workshop
          </button>
          <button type="button" className="maintenance-button-secondary-maintenance" onClick={() => setShowPrint(true)}>
            Print / PDF
          </button>
          {!readOnly ? (
            <>
              <button type="button" className="maintenance-button-secondary-maintenance" onClick={handleSave} disabled={saving || submitting || submittingEstimate} aria-busy={saving}>
                {saving ? (
                  <>
                    <FaSpinner className="workshop-btn-spinner" aria-hidden /> Saving…
                  </>
                ) : 'Save draft'}
              </button>
              <button
                type="button"
                className="maintenance-button-primary-maintenance"
                onClick={handleSubmitEstimate}
                disabled={submittingEstimate || saving || submitting}
                aria-busy={submittingEstimate}
                title="Send inspection / parts / loss value for Fleet approval"
              >
                {submittingEstimate ? (
                  <>
                    <FaSpinner className="workshop-btn-spinner" aria-hidden /> Submitting estimate…
                  </>
                ) : 'Submit estimate'}
              </button>
              {estimateApproved ? (
                <button type="button" className="maintenance-button-secondary-maintenance" onClick={handleSubmit} disabled={submitting || saving || submittingEstimate} aria-busy={submitting}>
                  {submitting ? (
                    <>
                      <FaSpinner className="workshop-btn-spinner" aria-hidden /> Submitting…
                    </>
                  ) : 'Submit to HR'}
                </button>
              ) : null}
            </>
          ) : null}
        </div>
      </div>

      {viewOnly && !submitted ? (
        <div className="maintenance-feedback-maintenance warning">
          Read-only view. The assigned technician fills and submits this report from Workshop → Incidents.
        </div>
      ) : null}

      {message ? (
        <div className={`maintenance-feedback-maintenance ${message.includes('failed') || message.includes('Mark') ? 'warning' : 'success'}`}>
          {message}
        </div>
      ) : null}

      <IncidentSnapshot incident={report.incident} />

      {!estimateApproved ? (
        <div className="maintenance-feedback-maintenance warning">
          {awaitingEstimateApproval
            ? 'Estimate is awaiting Fleet approval. Step 4 · Practical check unlocks after approval.'
            : 'Complete steps 1–3 and submit the estimate. Step 4 · Practical check appears after Fleet approves the estimate.'}
        </div>
      ) : null}

      <div className="war-tabs">
        {sections.map((s) => (
          <button
            key={s.n}
            type="button"
            className={`war-tab${section === s.n ? ' war-tab--active' : ''}`}
            onClick={() => setSection(s.n)}
          >
            {s.title}
          </button>
        ))}
      </div>

      <div className="war-panel">
        {section === 1 && (
          <div className="war-stack">
            <p className="war-hint">
              Confirm pilot and aircraft details against the pilot-submitted incident above.
              Licence / kit fields can be completed by workshop if missing.
            </p>
            <div className="war-grid">
              {[
                ['pilot_full_name', "Pilot's name (with initials)"],
                ['licence_number', 'Licence / Certificate number'],
                ['aircraft_type', 'Drone category'],
                ['aircraft_registration', 'Drone kit number'],
                ['aircraft_serial', 'Drone number / serial'],
                ['accident_datetime', 'Date and time of accident'],
                ['accident_place', 'Estate / place of accident'],
                ['persons_injured', 'Persons injured (details)'],
              ].map(([key, label]) => (
                <label key={key} className="war-field">
                  <span>{label}</span>
                  <input
                    disabled={readOnly}
                    value={form[key] || ''}
                    onChange={(e) => setField(key, e.target.value)}
                  />
                </label>
              ))}
              <label className="war-field">
                <span>Was any person injured as a result of the accident?</span>
                <select disabled={readOnly} value={form.injury_occurred || ''} onChange={(e) => setField('injury_occurred', e.target.value)}>
                  {YES_NO.map((o) => <option key={o.value || 'x'} value={o.value}>{o.label}</option>)}
                </select>
              </label>
              <label className="war-field">
                <span>Was any person&apos;s or government property damaged?</span>
                <select disabled={readOnly} value={form.property_damaged || ''} onChange={(e) => setField('property_damaged', e.target.value)}>
                  {YES_NO.map((o) => <option key={o.value || 'x'} value={o.value}>{o.label}</option>)}
                </select>
              </label>
            </div>
          </div>
        )}

        {section === 2 && (
          <div className="war-stack">
            <h3>Parts damaged</h3>
            {damagedItems.map((row, idx) => (
              <div key={`dmg-${idx}`} className="war-damage-row">
                <input
                  disabled={readOnly}
                  placeholder="Part / item"
                  value={row.damaged_item}
                  onChange={(e) => {
                    const next = [...damagedItems];
                    next[idx] = { ...next[idx], damaged_item: e.target.value };
                    setDamagedItems(next);
                  }}
                />
                <input
                  disabled={readOnly}
                  type="number"
                  placeholder="Qty"
                  value={row.quantity}
                  onChange={(e) => {
                    const next = [...damagedItems];
                    next[idx] = { ...next[idx], quantity: e.target.value };
                    setDamagedItems(next);
                  }}
                />
                <input
                  disabled={readOnly}
                  placeholder="Remarks"
                  value={row.remarks}
                  onChange={(e) => {
                    const next = [...damagedItems];
                    next[idx] = { ...next[idx], remarks: e.target.value };
                    setDamagedItems(next);
                  }}
                />
                {!readOnly ? (
                  <button
                    type="button"
                    className="maintenance-button-secondary-maintenance"
                    onClick={() => setDamagedItems(damagedItems.filter((_, i) => i !== idx))}
                  >
                    Remove
                  </button>
                ) : null}
              </div>
            ))}
            {!readOnly ? (
              <button
                type="button"
                className="maintenance-button-secondary-maintenance"
                onClick={() => setDamagedItems([...damagedItems, { damaged_item: '', quantity: 1, item_value: '', remarks: '', recommended_action: '' }])}
              >
                Add part / item
              </button>
            ) : null}

            <label className="war-field war-field--full">
              <span>Observations of the inspecting officer</span>
              <textarea
                disabled={readOnly}
                rows={4}
                value={form.investigating_officer_cert || ''}
                onChange={(e) => setField('investigating_officer_cert', e.target.value)}
              />
            </label>
            <label className="war-field war-field--full">
              <span>According to the facts observed, this accident occurred due to</span>
              <textarea
                disabled={readOnly}
                rows={3}
                value={form.accident_cause || ''}
                onChange={(e) => setField('accident_cause', e.target.value)}
              />
            </label>
            <label className="war-field war-field--full">
              <span>Recommended action / liability note for the pilot</span>
              <textarea
                disabled={readOnly}
                rows={3}
                value={form.recommended_action_against_pilot || ''}
                onChange={(e) => setField('recommended_action_against_pilot', e.target.value)}
              />
            </label>
            <label className="war-field">
              <span>Estate / ASC work affected</span>
              <input
                disabled={readOnly}
                value={form.estate_work_affected || ''}
                onChange={(e) => setField('estate_work_affected', e.target.value)}
              />
            </label>
            <label className="war-field">
              <span>Pilot determined liable (name)</span>
              <input
                disabled={readOnly}
                value={form.pilot_liable_name || ''}
                onChange={(e) => setField('pilot_liable_name', e.target.value)}
              />
            </label>
            <label className="war-field">
              <span>Inspecting officer date</span>
              <input
                type="date"
                disabled={readOnly}
                value={form.investigating_officer_date || ''}
                onChange={(e) => setField('investigating_officer_date', e.target.value)}
              />
            </label>
          </div>
        )}

        {section === 3 && (
          <div className="war-stack">
            <h3>Loss report — prices</h3>
            {damagedItems.map((row, idx) => (
              <div key={`val-${idx}`} className="war-damage-row">
                <span>{row.damaged_item || `Item ${idx + 1}`}</span>
                <input
                  disabled={readOnly}
                  type="number"
                  placeholder="Price per part"
                  value={row.item_value}
                  onChange={(e) => {
                    const next = [...damagedItems];
                    next[idx] = { ...next[idx], item_value: e.target.value };
                    setDamagedItems(next);
                  }}
                />
                <input
                  disabled={readOnly}
                  placeholder="Cannot reuse / action"
                  value={row.recommended_action}
                  onChange={(e) => {
                    const next = [...damagedItems];
                    next[idx] = { ...next[idx], recommended_action: e.target.value };
                    setDamagedItems(next);
                  }}
                />
              </div>
            ))}
            <label className="war-field">
              <span>Estimate date (Technical Officer)</span>
              <input
                type="date"
                disabled={readOnly}
                value={form.technical_officer_date || todayYmd()}
                onChange={(e) => setField('technical_officer_date', e.target.value)}
              />
            </label>
          </div>
        )}

        {section === 4 && estimateApproved && (
          <div className="war-stack">
            <p className="war-hint">
              After the practical inspection is finished, mark it complete. Pre-flight checklist
              and full drone investigation continue on the HR inquiry.
            </p>
            <div className="war-grid">
              <label className="war-field">
                <span>Practical check completed?</span>
                <select
                  disabled={readOnly}
                  value={form.practical_check_done || ''}
                  onChange={(e) => setField('practical_check_done', e.target.value)}
                >
                  {YES_NO.map((o) => <option key={o.value || 'x'} value={o.value}>{o.label}</option>)}
                </select>
              </label>
              <label className="war-field">
                <span>Practical check date</span>
                <input
                  type="date"
                  disabled={readOnly}
                  value={form.practical_check_date || todayYmd()}
                  onChange={(e) => setField('practical_check_date', e.target.value)}
                />
              </label>
            </div>
            <label className="war-field war-field--full">
              <span>Practical check notes</span>
              <textarea
                disabled={readOnly}
                rows={4}
                value={form.practical_check_notes || ''}
                onChange={(e) => setField('practical_check_notes', e.target.value)}
                placeholder="What was checked on the bench / airframe / systems"
              />
            </label>
          </div>
        )}
      </div>

      {showPrint ? (
        <WorkshopAccidentReportPrint
          form={form}
          damagedItems={damagedItems}
          incident={report.incident}
          meta={{
            incidentId: report.incident_id,
            reportId: report.id,
            draft: !submitted,
            status: report.status,
          }}
          onClose={() => setShowPrint(false)}
        />
      ) : null}
    </div>
  );
}
