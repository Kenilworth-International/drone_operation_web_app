import React from 'react';
import './investigationPrint.css';
import { downloadHrInvestigationPdf } from './investigationPdfExport';

const EVIDENCE = [
  ['photos', 'Photos'],
  ['flight_logs', 'Flight Logs'],
  ['controller_logs', 'Drone Controller Logs'],
  ['video', 'Video Evidence'],
  ['pilot_statements', 'Pilot Statements'],
  ['site_inspection', 'Site Inspection'],
];

const ACTIONS = [
  ['flight_stopped', 'Flight stopped'],
  ['battery_disconnected', 'Battery disconnected'],
  ['area_secured', 'Area secured'],
  ['photos_taken', 'Photos taken'],
  ['reported_supervisor', 'Reported to supervisor'],
  ['sent_to_workshop', 'Drone sent to workshop'],
];

const FINDINGS = {
  no_mechanical: 'No mechanical fault detected',
  possible_hardware: 'Possible hardware fault',
  confirmed_hardware: 'Confirmed hardware fault',
};

export default function HrInvestigationReportPrint({ form = {}, meta = {}, onClose }) {
  const draft = meta.draft || meta.status === 'draft';
  const evidence = form.evidence || {};
  const actions = form.immediate_actions || {};

  return (
    <div className="inv-print-overlay" role="dialog" aria-modal="true">
      <div className="inv-print-sheet">
        <div className="inv-print-toolbar">
          <strong>Drone Accident Investigation Report</strong>
          <div className="inv-print-toolbar-actions">
            <button type="button" className="hrm-inv-btn hrm-inv-btn--ghost" onClick={() => window.print()}>
              Print
            </button>
            <button
              type="button"
              className="hrm-inv-btn"
              onClick={() => downloadHrInvestigationPdf({ form, meta: { ...meta, draft } })}
            >
              Download PDF
            </button>
            <button type="button" className="hrm-inv-btn hrm-inv-btn--ghost" onClick={onClose}>
              Close
            </button>
          </div>
        </div>

        <div className="inv-print-doc">
          <h1>Drone Accident Investigation Report</h1>
          <p className="inv-print-sub">
            Investigation #{meta.investigationId || '—'}
            {meta.incidentId ? ` · Incident #${meta.incidentId}` : ''}
          </p>
          {draft ? <span className="inv-print-draft">Draft</span> : null}

          <h2>Accident Information</h2>
          <table className="inv-print-table">
            <tbody>
              {[
                ['Accident Date & Time', form.accident_datetime],
                ['Location (GPS / Estate / Site)', form.location],
                ['Drone Model / Serial No.', form.drone_model_serial],
                ['Pilot / Operator Name', form.pilot_name],
                ['Flight Operation Type', form.flight_operation_type],
              ].map(([k, v]) => (
                <tr key={k}>
                  <th>{k}</th>
                  <td>{v || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h2>Pilot Incident Statement</h2>
          <p><strong>Detailed Description</strong></p>
          <div className="inv-print-block">{form.pilot_statement || '—'}</div>
          <p><strong>Immediate Cause / What happened? (Pilot Opinion)</strong></p>
          <div className="inv-print-block">{form.immediate_cause_pilot || '—'}</div>

          <h2>Pre-Flight Checklist</h2>
          <table className="inv-print-table">
            <tbody>
              {Object.entries(form.checklist || {}).filter(([, v]) => v != null && v !== '').map(([k, v]) => (
                <tr key={k}>
                  <th>{k.replace(/_/g, ' ')}</th>
                  <td>{v}</td>
                </tr>
              ))}
              {!Object.values(form.checklist || {}).some((v) => v != null && v !== '') ? (
                <tr>
                  <th colSpan={2}>Checklist not completed</th>
                </tr>
              ) : null}
            </tbody>
          </table>

          <h2>Evidence Reviewed</h2>
          <div className="inv-print-checks">
            {EVIDENCE.map(([k, label]) => (
              <div key={k}>{evidence[k] ? '☑' : '☐'} {label}</div>
            ))}
          </div>

          <h2>Damage Assessment</h2>
          <div className="inv-print-block">{form.damage_assessment || '—'}</div>

          <h2>Immediate Actions Taken</h2>
          <div className="inv-print-checks">
            {ACTIONS.map(([k, label]) => (
              <div key={k}>{actions[k] ? '☑' : '☐'} {label}</div>
            ))}
          </div>
          <p>Other: {actions.other || '—'}</p>

          <h2>Technical Inspection Findings</h2>
          <div className="inv-print-block">
            {FINDINGS[form.technical_findings] || form.technical_findings || '—'}
          </div>
          <p>Workshop Officer: {form.workshop_officer_name || '—'}</p>

          <h2>Root Cause Analysis</h2>
          <table className="inv-print-table">
            <tbody>
              <tr>
                <th>Primary Cause</th>
                <td>{form.primary_cause || '—'}</td>
              </tr>
              <tr>
                <th>Secondary Causes</th>
                <td>{form.secondary_causes || '—'}</td>
              </tr>
              <tr>
                <th>Preventive Measures</th>
                <td>{form.preventive_measures || '—'}</td>
              </tr>
              <tr>
                <th>Severity</th>
                <td>{form.severity || '—'}</td>
              </tr>
            </tbody>
          </table>

          <h2>Management Decision</h2>
          <div className="inv-print-block">
            {(form.management_decision || []).length
              ? (form.management_decision || []).map((d) => `☑ ${d}`).join('\n')
              : '—'}
          </div>
          <p><strong>Directions of the Operations Director</strong></p>
          <div className="inv-print-block">{form.ops_director_directions || '—'}</div>
          <div className="inv-print-sig">Date: {form.ops_director_date || '…………'}</div>
          <p><strong>Directions of the Managing Director</strong></p>
          <div className="inv-print-block">{form.managing_director_directions || '—'}</div>
          <div className="inv-print-sig">Date: {form.managing_director_date || '…………'}</div>
          <p><strong>Remarks</strong></p>
          <div className="inv-print-block">{form.remarks || '—'}</div>

          <h2>Cost Recovery Decision</h2>
          <table className="inv-print-table">
            <tbody>
              {[
                ['Total Repair Cost', form.total_repair_cost],
                ['Company Coverage', form.company_coverage],
                ['Pilot Liability', form.pilot_liability],
                ['Payment Method', form.payment_method],
              ].map(([k, v]) => (
                <tr key={k}>
                  <th>{k}</th>
                  <td>{v || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {form.annexure_links ? (
            <>
              <h2>Annexures</h2>
              <div className="inv-print-block">{form.annexure_links}</div>
            </>
          ) : null}

          <h2>Final Approval</h2>
          <table className="inv-print-table">
            <thead>
              <tr>
                <th>Role</th>
                <td>Name</td>
                <td>Signature</td>
              </tr>
            </thead>
            <tbody>
              {['Pilot', 'Operations Manager', 'Workshop Supervisor', 'Management'].map((role) => (
                <tr key={role}>
                  <th>{role}</th>
                  <td>……………………</td>
                  <td>……………………</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
