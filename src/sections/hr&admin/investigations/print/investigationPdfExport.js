import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

function addTitle(doc, title, subtitle) {
  doc.setFont('times', 'bold');
  doc.setFontSize(14);
  doc.text(title, 105, 16, { align: 'center' });
  if (subtitle) {
    doc.setFont('times', 'normal');
    doc.setFontSize(10);
    doc.text(subtitle, 105, 22, { align: 'center' });
  }
}

function sectionHeading(doc, y, text) {
  doc.setFont('times', 'bold');
  doc.setFontSize(11);
  doc.text(text, 14, y);
  doc.setDrawColor(30);
  doc.line(14, y + 1.5, 196, y + 1.5);
  return y + 7;
}

function kvTable(doc, startY, rows) {
  autoTable(doc, {
    startY,
    theme: 'grid',
    styles: { font: 'times', fontSize: 9, cellPadding: 2 },
    headStyles: { fillColor: [240, 240, 240], textColor: 20, fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 70 }, 1: { cellWidth: 112 } },
    body: rows,
    margin: { left: 14, right: 14 },
  });
  return doc.lastAutoTable.finalY + 6;
}

function paragraph(doc, y, label, text) {
  doc.setFont('times', 'bold');
  doc.setFontSize(9);
  doc.text(label, 14, y);
  doc.setFont('times', 'normal');
  const lines = doc.splitTextToSize(String(text || '—'), 182);
  doc.text(lines, 14, y + 5);
  return y + 5 + lines.length * 4.2 + 4;
}

export function downloadWorkshopAccidentPdf({ form = {}, damagedItems = [], incident = null, meta = {} }) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  addTitle(doc, 'Drone Accident Report (Workshop)', meta.subtitle || `Incident #${meta.incidentId || '—'}`);
  let y = 28;
  if (meta.draft) {
    doc.setTextColor(180, 83, 9);
    doc.setFontSize(10);
    doc.text('DRAFT', 14, y);
    doc.setTextColor(0);
    y += 6;
  }

  y = sectionHeading(doc, y, 'Pilot-submitted incident');
  y = kvTable(doc, y, [
    ['Incident ID', incident?.id != null ? String(incident.id) : ''],
    ['Pilot', incident?.pilot_name || ''],
    ['When', incident ? [incident.date, incident.time].filter(Boolean).join(' ') : ''],
    ['Estate', incident?.estate_name || ''],
    ['Type', incident?.incident_type_name || incident?.type || ''],
    ['Serial', incident?.device_serial || ''],
  ]);
  y = paragraph(doc, y, 'Pilot notes', incident?.investigation_notes || '');

  y = sectionHeading(doc, y, '1. Verified pilot & aircraft');
  y = kvTable(doc, y, [
    ["Pilot's name", form.pilot_full_name || ''],
    ['Licence / certificate', form.licence_number || ''],
    ['Drone category', form.aircraft_type || ''],
    ['Kit / registration', form.aircraft_registration || ''],
    ['Serial', form.aircraft_serial || ''],
    ['Date and time', form.accident_datetime || ''],
    ['Place', form.accident_place || ''],
    ['Person injured?', form.injury_occurred || ''],
    ['Property damaged?', form.property_damaged || ''],
  ]);

  if (y > 230) {
    doc.addPage();
    y = 16;
  }
  y = sectionHeading(doc, y, '2. Inspection & parts');
  y = paragraph(doc, y, 'Observations', form.investigating_officer_cert || '');
  y = paragraph(doc, y, 'Accident occurred due to', form.accident_cause || '');
  y = paragraph(doc, y, 'Recommended action / liability', form.recommended_action_against_pilot || '');

  const itemRows = (damagedItems || [])
    .filter((d) => d?.damaged_item)
    .map((d, i) => [String(i + 1), d.damaged_item, String(d.quantity ?? ''), String(d.item_value ?? ''), d.remarks || '']);
  if (itemRows.length) {
    autoTable(doc, {
      startY: y,
      head: [['No.', 'Part / item', 'Qty', 'Price', 'Remarks']],
      body: itemRows,
      theme: 'grid',
      styles: { font: 'times', fontSize: 9 },
      headStyles: { fillColor: [240, 240, 240], textColor: 20 },
      margin: { left: 14, right: 14 },
    });
    y = doc.lastAutoTable.finalY + 8;
  }

  y = sectionHeading(doc, y, '3. Practical check');
  y = kvTable(doc, y, [
    ['Completed?', form.practical_check_done || ''],
    ['Date', form.practical_check_date || ''],
  ]);
  y = paragraph(doc, y, 'Notes', form.practical_check_notes || '');

  doc.save(`drone-accident-report-${meta.incidentId || meta.reportId || 'draft'}.pdf`);
}

export function downloadHrInvestigationPdf({ form = {}, meta = {} }) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  addTitle(doc, 'Drone Accident Investigation Report', meta.subtitle || `Investigation #${meta.investigationId || '—'}`);
  let y = 28;
  if (meta.draft) {
    doc.setTextColor(180, 83, 9);
    doc.setFontSize(10);
    doc.text('DRAFT', 14, y);
    doc.setTextColor(0);
    y += 6;
  }

  y = sectionHeading(doc, y, 'Accident Information');
  y = kvTable(doc, y, [
    ['Accident Date & Time', form.accident_datetime || ''],
    ['Location (GPS / Estate / Site)', form.location || ''],
    ['Drone Model / Serial No.', form.drone_model_serial || ''],
    ['Pilot / Operator Name', form.pilot_name || ''],
    ['Flight Operation Type', form.flight_operation_type || ''],
  ]);

  y = sectionHeading(doc, y, 'Pilot Incident Statement');
  y = paragraph(doc, y, 'Detailed Description', form.pilot_statement || '');
  y = paragraph(doc, y, 'Immediate Cause / What happened?', form.immediate_cause_pilot || '');

  y = sectionHeading(doc, y, 'Pre-Flight Checklist');
  const checklist = form.checklist || {};
  const checkRows = Object.keys(checklist)
    .filter((k) => checklist[k] != null && checklist[k] !== '')
    .map((k) => [k.replace(/_/g, ' '), checklist[k]]);
  if (checkRows.length) {
    y = kvTable(doc, y, checkRows);
  } else {
    y = paragraph(doc, y, 'Checklist', 'Not completed');
  }

  if (y > 240) {
    doc.addPage();
    y = 16;
  }
  y = sectionHeading(doc, y, 'Evidence Reviewed');
  const ev = form.evidence || {};
  y = kvTable(doc, y, [
    ['Photos', ev.photos ? 'Yes' : 'No'],
    ['Flight Logs', ev.flight_logs ? 'Yes' : 'No'],
    ['Drone Controller Logs', ev.controller_logs ? 'Yes' : 'No'],
    ['Video Evidence', ev.video ? 'Yes' : 'No'],
    ['Pilot Statements', ev.pilot_statements ? 'Yes' : 'No'],
    ['Site Inspection', ev.site_inspection ? 'Yes' : 'No'],
  ]);

  y = paragraph(doc, y, 'Damage Assessment', form.damage_assessment || '');

  const act = form.immediate_actions || {};
  y = sectionHeading(doc, y, 'Immediate Actions Taken');
  y = kvTable(doc, y, [
    ['Flight stopped', act.flight_stopped ? 'Yes' : 'No'],
    ['Battery disconnected', act.battery_disconnected ? 'Yes' : 'No'],
    ['Area secured', act.area_secured ? 'Yes' : 'No'],
    ['Photos taken', act.photos_taken ? 'Yes' : 'No'],
    ['Reported to supervisor', act.reported_supervisor ? 'Yes' : 'No'],
    ['Drone sent to workshop', act.sent_to_workshop ? 'Yes' : 'No'],
    ['Other', act.other || ''],
  ]);

  if (y > 230) {
    doc.addPage();
    y = 16;
  }
  y = sectionHeading(doc, y, 'Technical Inspection & Root Cause');
  const findingsLabel = {
    no_mechanical: 'No mechanical fault detected',
    possible_hardware: 'Possible hardware fault',
    confirmed_hardware: 'Confirmed hardware fault',
  }[form.technical_findings] || form.technical_findings || '';
  y = kvTable(doc, y, [
    ['Technical findings', findingsLabel],
    ['Workshop officer', form.workshop_officer_name || ''],
    ['Primary cause', form.primary_cause || ''],
    ['Secondary causes', form.secondary_causes || ''],
    ['Severity', form.severity || ''],
  ]);
  y = paragraph(doc, y, 'Preventive measures', form.preventive_measures || '');
  y = paragraph(doc, y, 'Management decision', (form.management_decision || []).join(', '));
  y = paragraph(doc, y, 'Operations Director directions', form.ops_director_directions || '');
  y = paragraph(doc, y, 'Operations Director date', form.ops_director_date || '');
  y = paragraph(doc, y, 'Managing Director directions', form.managing_director_directions || '');
  y = paragraph(doc, y, 'Managing Director date', form.managing_director_date || '');
  y = paragraph(doc, y, 'Remarks', form.remarks || '');

  y = sectionHeading(doc, y, 'Cost Recovery');
  kvTable(doc, y, [
    ['Total Repair Cost', form.total_repair_cost || ''],
    ['Company Coverage', form.company_coverage || ''],
    ['Pilot Liability', form.pilot_liability || ''],
    ['Payment Method', form.payment_method || ''],
  ]);

  doc.save(`investigation-report-${meta.investigationId || meta.reportId || 'draft'}.pdf`);
}
