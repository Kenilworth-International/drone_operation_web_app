import React from 'react';
import './investigationPrint.css';
import { downloadWorkshopAccidentPdf } from './investigationPdfExport';

export default function WorkshopAccidentReportPrint({
  form = {},
  damagedItems = [],
  incident = null,
  meta = {},
  onClose,
}) {
  const draft = meta.draft || meta.status === 'draft';

  return (
    <div className="inv-print-overlay" role="dialog" aria-modal="true">
      <div className="inv-print-sheet">
        <div className="inv-print-toolbar">
          <strong>Drone Accident Report (Workshop)</strong>
          <div className="inv-print-toolbar-actions">
            <button type="button" className="hrm-inv-btn hrm-inv-btn--ghost" onClick={() => window.print()}>
              Print
            </button>
            <button
              type="button"
              className="hrm-inv-btn"
              onClick={() => downloadWorkshopAccidentPdf({ form, damagedItems, incident, meta: { ...meta, draft } })}
            >
              Download PDF
            </button>
            <button type="button" className="hrm-inv-btn hrm-inv-btn--ghost" onClick={onClose}>
              Close
            </button>
          </div>
        </div>

        <div className="inv-print-doc">
          <h1>Drone Accident Report</h1>
          <p className="inv-print-sub">
            Workshop collection · Incident #{meta.incidentId || '—'}
            {meta.reportId ? ` · Report #${meta.reportId}` : ''}
          </p>
          {draft ? <span className="inv-print-draft">Draft</span> : null}

          <h2>Pilot-submitted incident</h2>
          <table className="inv-print-table">
            <tbody>
              {[
                ['Incident ID', incident?.id],
                ['Pilot', incident?.pilot_name],
                ['When', incident ? [incident.date, incident.time].filter(Boolean).join(' ') : ''],
                ['Estate', incident?.estate_name],
                ['Type', incident?.incident_type_name || incident?.type],
                ['Serial', incident?.device_serial],
                ['Pilot notes', incident?.investigation_notes],
              ].map(([k, v]) => (
                <tr key={k}>
                  <th>{k}</th>
                  <td>{v || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h2>1. Verified pilot &amp; aircraft</h2>
          <table className="inv-print-table">
            <tbody>
              {[
                ["Pilot's name", form.pilot_full_name],
                ['Licence / certificate', form.licence_number],
                ['Drone category', form.aircraft_type],
                ['Kit / registration', form.aircraft_registration],
                ['Serial', form.aircraft_serial],
                ['Date and time', form.accident_datetime],
                ['Place', form.accident_place],
                ['Persons injured', form.persons_injured],
                ['Injury occurred?', form.injury_occurred],
                ['Property damaged?', form.property_damaged],
              ].map(([k, v]) => (
                <tr key={k}>
                  <th>{k}</th>
                  <td>{v || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h2>2. Inspection &amp; parts</h2>
          <div className="inv-print-block">{form.investigating_officer_cert || '—'}</div>
          <p><strong>Cause (workshop observation):</strong></p>
          <div className="inv-print-block">{form.accident_cause || '—'}</div>
          <p><strong>Recommended action / liability:</strong></p>
          <div className="inv-print-block">{form.recommended_action_against_pilot || '—'}</div>

          <h2>3. Loss report — parts</h2>
          <table className="inv-print-table">
            <thead>
              <tr>
                <th>No.</th>
                <td>Part / item</td>
                <td>Qty</td>
                <td>Price</td>
                <td>Remarks</td>
              </tr>
            </thead>
            <tbody>
              {(damagedItems || []).filter((d) => d?.damaged_item).map((d, i) => (
                <tr key={`p-${i}`}>
                  <th>{i + 1}</th>
                  <td>{d.damaged_item}</td>
                  <td>{d.quantity ?? ''}</td>
                  <td>{d.item_value ?? ''}</td>
                  <td>{d.remarks || d.recommended_action || ''}</td>
                </tr>
              ))}
              {!(damagedItems || []).some((d) => d?.damaged_item) ? (
                <tr>
                  <th colSpan={5}>No damaged items listed</th>
                </tr>
              ) : null}
            </tbody>
          </table>
          <p><strong>Estimate date (Technical Officer):</strong> {form.technical_officer_date || '—'}</p>

          <h2>4. Practical check</h2>
          <table className="inv-print-table">
            <tbody>
              <tr>
                <th>Completed?</th>
                <td>{form.practical_check_done || '—'}</td>
              </tr>
              <tr>
                <th>Date</th>
                <td>{form.practical_check_date || '—'}</td>
              </tr>
              <tr>
                <th>Notes</th>
                <td>{form.practical_check_notes || '—'}</td>
              </tr>
            </tbody>
          </table>

          <p className="inv-print-sub">
            Pre-flight checklist, Ops/MD directions, and drone investigation are recorded on the HR inquiry report.
          </p>
        </div>
      </div>
    </div>
  );
}
