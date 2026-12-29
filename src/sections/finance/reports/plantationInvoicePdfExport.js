import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { COMPANY } from '../../../config/companyConstants';
import {
  isBillableServiceLine,
  sumInvoiceLineHa,
  sumInvoiceLinePlans,
} from './plantationInvoiceFuelSurcharge';

function invoiceContactPhone(source) {
  return (
    COMPANY.emergencyContact ||
    COMPANY.phone ||
    (source && source.telephone ? String(source.telephone) : '') ||
    ''
  );
}

const formatMoney = (n) =>
  Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function formatPlanCount(row) {
  if (!isBillableServiceLine(row) || row.line_type === 'fuel_surcharge') return '—';
  if (row.plan_count == null || row.plan_count === '') return '—';
  return String(Number(row.plan_count));
}

function buildInvoiceLineTableRows(lineItems, { showPlans = false, showDate = false, invoiceDate = null } = {}) {
  const rows = (lineItems || []).map((row) => {
    const base = [];
    if (showDate) {
      base.push(formatDisplayDate(row.date || invoiceDate));
    }
    if (showPlans) {
      base.push(`${row.activity || ''}\n${row.description || ''}`, formatPlanCount(row));
    } else {
      base.push(row.activity || '', row.description || '');
    }
    base.push(formatMoney(row.qty), formatMoney(row.rate), formatMoney(row.amount));
    return base;
  });
  const totalRow = [];
  if (showDate) totalRow.push('');
  totalRow.push('Total');
  if (showPlans) {
    totalRow.push(String(sumInvoiceLinePlans(lineItems)));
  } else {
    totalRow.push('');
  }
  totalRow.push(
    formatMoney(sumInvoiceLineHa(lineItems)),
    '',
    formatMoney((lineItems || []).reduce((s, li) => s + (Number(li.amount) || 0), 0))
  );
  rows.push(totalRow);
  return rows;
}

const formatDisplayDate = (d) => {
  if (!d) return '-';
  const text = String(d).trim();
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return `${match[2]}/${match[3]}/${match[1]}`;
  return text;
};

function addressLines(text) {
  if (text == null || String(text).trim() === '') return [];
  return String(text)
    .split(/[,\n\r]+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/** Split total width across columns (sums exactly to total). */
function splitTableWidths(total, ratios) {
  const raw = ratios.map((r) => Math.floor(total * r * 10) / 10);
  const used = raw.reduce((s, w) => s + w, 0);
  raw[raw.length - 1] = Math.round((raw[raw.length - 1] + (total - used)) * 10) / 10;
  return raw;
}

function tryAddLogo(doc, x, y, w, h) {
  try {
    const logoPath = `${window.location.origin}${process.env.PUBLIC_URL || ''}/assets/images/kenilowrthlogoDark.png`;
    doc.addImage(logoPath, 'PNG', x, y, w, h);
  } catch {
    /* logo optional */
  }
}

/**
 * Draw org header flush to the right margin; all lines share one left edge (left-aligned).
 * @returns {number} y after the last line
 */
function drawRightOrgBlock(doc, { title, detailLines }, rightX, startY) {
  const titleText = String(title || '').trim();
  const details = (detailLines || []).map((l) => String(l ?? '').trim()).filter(Boolean);
  // Keep company name on one line: shrink until it fits beside the logo.
  const maxTitleWidth = Math.max(70, rightX - 48);
  let titleSize = 9;
  doc.setFont('helvetica', 'bold');
  while (titleSize > 7) {
    doc.setFontSize(titleSize);
    if (!titleText || doc.getTextWidth(titleText) <= maxTitleWidth) break;
    titleSize -= 0.5;
  }
  doc.setFontSize(titleSize);
  const titleW = titleText ? doc.getTextWidth(titleText) : 0;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const detailW = details.length ? Math.max(...details.map((line) => doc.getTextWidth(line))) : 0;
  const leftX = rightX - Math.max(titleW, detailW, 0);

  let yy = startY;
  if (titleText) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(titleSize);
    doc.text(titleText, leftX, yy, { align: 'left' });
    yy += 4.5;
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  details.forEach((line) => {
    doc.text(line, leftX, yy, { align: 'left' });
    yy += 4;
  });
  return yy;
}

/**
 * One Supplier / Purchaser column: underlined heading, bold name, detail lines.
 * @returns {number} y after the last line
 */
function drawPartyColumn(doc, { heading, taxLine, name, subLine, lines }, x, startY, width) {
  let yy = startY;
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bolditalic');
  doc.text(heading, x, yy);
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.25);
  doc.line(x, yy + 0.8, x + doc.getTextWidth(heading), yy + 0.8);
  yy += 5;

  const write = (text) => {
    const value = String(text ?? '').trim();
    if (!value) return;
    doc.splitTextToSize(value, width).forEach((part) => {
      doc.text(part, x, yy);
      yy += 4.5;
    });
  };

  doc.setFont('helvetica', 'normal');
  write(taxLine);
  doc.setFont('helvetica', 'bold');
  write(name);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  write(subLine);
  doc.setFontSize(9);
  (lines || []).forEach(write);
  return yy;
}

/**
 * Build and download plantation tax invoice as A4 PDF.
 * @param {object} invoice
 */
export function downloadPlantationInvoicePdf(invoice) {
  const doc = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const tableWidth = pageWidth - margin * 2;
  let y = 14;

  tryAddLogo(doc, margin, y, 28, 28);

  const orgRightX = pageWidth - margin;
  const orgName = invoice.org_name || 'Organization';
  const orgAddr = invoice.org_address_lines?.length
    ? invoice.org_address_lines
    : addressLines(invoice.org_address);
  // ICT Master Data → Invoice organization fields (BR / VAT / TIN) — no companyConstants fallback.
  const govtUid = String(invoice.br || '').trim();
  const vatNo = String(invoice.vat_no || '').trim();
  const tinNo = String(invoice.tin_no || '').trim();
  const contactPhone = invoiceContactPhone(invoice);
  const orgDetailLines = [
    ...orgAddr,
    contactPhone || null,
    invoice.email ? String(invoice.email) : null,
    govtUid ? `Govt. UID: ${govtUid}` : null,
    tinNo ? `TIN: ${tinNo}` : null,
    vatNo ? `VAT Registration No: ${vatNo}` : null,
  ].filter(Boolean);

  const orgY = drawRightOrgBlock(
    doc,
    { title: orgName, detailLines: orgDetailLines },
    orgRightX,
    y + 4
  );

  y = Math.max(y + 36, orgY + 5);
  const isCreditNoteHeader = String(invoice.invoice_type || '') === 'credit_note';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(15, 76, 117);
  const docTitle =
    String(invoice.invoice_type || '') === 'pre'
      ? 'TAX INVOICE'
      : isCreditNoteHeader
        ? 'CREDIT NOTE'
        : 'SETTLEMENT INVOICE';
  doc.text(docTitle, pageWidth / 2, y, { align: 'center' });
  doc.setTextColor(0, 0, 0);
  y += 10;

  const supplierX = margin;
  const purchaserX = margin + tableWidth / 2 + 8;
  const supplierWidth = purchaserX - supplierX - 10;
  const purchaserWidth = pageWidth - margin - purchaserX;

  // Date on the left, document number on the right.
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const dateLabel = isCreditNoteHeader ? 'Date of Credit Note:' : 'Date of Invoice:';
  const numberLabel = isCreditNoteHeader ? 'CREDIT NOTE NO:' : 'INVOICE NO:';
  doc.text(dateLabel, supplierX, y);
  // mysql returns DATE columns as JS Date objects on the server.
  const rawDate = invoice.invoice_date;
  const headerDate =
    rawDate instanceof Date && !Number.isNaN(rawDate.getTime())
      ? [rawDate.getMonth() + 1, rawDate.getDate(), rawDate.getFullYear()]
          .map((n) => String(n).padStart(2, '0'))
          .join('/')
      : formatDisplayDate(rawDate);
  doc.text(headerDate, supplierX + doc.getTextWidth(dateLabel) + 4, y);
  doc.text(numberLabel, purchaserX, y);
  doc.text(String(invoice.invoice_no || ''), purchaserX + doc.getTextWidth(numberLabel) + 4, y);

  const partiesY = y + 9;
  const supplierEndY = drawPartyColumn(
    doc,
    {
      heading: 'Supplier',
      taxLine: tinNo ? `TIN: ${tinNo}` : '',
      name: orgName,
      lines: [...orgAddr, contactPhone],
    },
    supplierX,
    partiesY,
    supplierWidth
  );

  let purchaserLines = invoice.bill_to_lines?.length
    ? invoice.bill_to_lines
    : addressLines(invoice.bill_to_address);
  if (!purchaserLines.length) {
    purchaserLines = invoice.ship_to_lines?.length
      ? invoice.ship_to_lines
      : addressLines(invoice.ship_to_address);
  }
  // Some customers keep their TIN / VAT number inside the address; show it above the name.
  const purchaserTax = purchaserLines.find((l) => /^(S?VAT|TIN)\b.*\d{6}/i.test(String(l).trim()));
  // Estate-based invoices are addressed to the estate, with the plantation as a sub-line.
  const purchaserEndY = drawPartyColumn(
    doc,
    {
      heading: 'Purchaser',
      taxLine: purchaserTax,
      name: invoice.bill_to_name || invoice.plantation_name,
      subLine: invoice.bill_to_name && invoice.plantation_name ? invoice.plantation_name : '',
      lines: purchaserLines.filter((l) => l !== purchaserTax),
    },
    purchaserX,
    partiesY,
    purchaserWidth
  );
  doc.setFont('helvetica', 'normal');
  doc.setLineWidth(0.2);

  y = Math.max(supplierEndY, purchaserEndY) + 5;

  const showPlansCol = String(invoice.invoice_type || '') === 'pre';
  const showDateCol = !showPlansCol;
  const lineRows = buildInvoiceLineTableRows(invoice.line_items, {
    showPlans: showPlansCol,
    showDate: showDateCol,
    invoiceDate: invoice.invoice_date,
  });
  const lineHead = showPlansCol
    ? ['ACTIVITY', 'PLANS', 'Ha', 'Rate (per Ha)', 'AMOUNT']
    : ['DATE', 'ACTIVITY', 'DESCRIPTION', 'Ha', 'RATE', 'AMOUNT'];
  const lineWidths = showPlansCol
    ? splitTableWidths(tableWidth, [0.44, 0.12, 0.14, 0.15, 0.15])
    : splitTableWidths(tableWidth, [0.12, 0.22, 0.28, 0.12, 0.12, 0.14]);
  const lineColStyles = showPlansCol
    ? {
        0: { cellWidth: lineWidths[0], halign: 'left' },
        1: { halign: 'right', cellWidth: lineWidths[1] },
        2: { halign: 'right', cellWidth: lineWidths[2] },
        3: { halign: 'right', cellWidth: lineWidths[3] },
        4: { halign: 'right', cellWidth: lineWidths[4] },
      }
    : {
        0: { cellWidth: lineWidths[0], halign: 'left' },
        1: { cellWidth: lineWidths[1], halign: 'left' },
        2: { cellWidth: lineWidths[2], halign: 'left' },
        3: { halign: 'right', cellWidth: lineWidths[3] },
        4: { halign: 'right', cellWidth: lineWidths[4] },
        5: { halign: 'right', cellWidth: lineWidths[5] },
      };

  autoTable(doc, {
    head: [lineHead],
    body: lineRows,
    startY: y,
    tableWidth,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2, overflow: 'linebreak' },
    headStyles: {
      fillColor: [232, 244, 252],
      textColor: [15, 76, 117],
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: lineColStyles,
    didParseCell: (data) => {
      if (data.section === 'body' && data.row.index === lineRows.length - 1) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fillColor = [248, 250, 252];
      }
    },
  });

  y = (doc.lastAutoTable?.finalY || y) + 8;

  const notice =
    'Draw your al payments to Kenilworth International Lanka (Pvt) Ltd(KWIL) only. company wil not liable for any payments to not reached under KWIL Any discrepancy kindly inform to the "finance@kenilworthinternational.com" with in 07 days from the date mentioned above. We wil not accept any complains after the due date. This is a computer guaranteed invoice hence no signature required.';

  const colMid = pageWidth / 2;
  doc.setFontSize(7);
  const noticeLines = doc.splitTextToSize(notice, colMid - margin - 4);
  doc.text(noticeLines, margin, y);

  const totalsX = colMid + 4;
  const totalW = pageWidth - margin - totalsX;
  const drawTotal = (label, value, yy, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 11 : 9);
    doc.text(label, totalsX, yy);
    doc.text(value, pageWidth - margin, yy, { align: 'right' });
  };
  let ty = y;
  drawTotal('SUBTOTAL', formatMoney(invoice.subtotal), ty);
  ty += 5;
  drawTotal('TAX', formatMoney(invoice.tax_total), ty);
  ty += 5;
  drawTotal('TOTAL', formatMoney(invoice.total), ty);
  ty += 7;
  const creditNoteDoc = String(invoice.invoice_type) === 'credit_note';
  if (!creditNoteDoc && Number(invoice.prepaid_applied) > 0) {
    drawTotal('PREPAID', `− ${formatMoney(invoice.prepaid_applied)}`, ty);
    ty += 5;
  }
  if (!creditNoteDoc && Number(invoice.prior_credit_applied) > 0) {
    drawTotal('M-2 CREDIT', `− ${formatMoney(invoice.prior_credit_applied)}`, ty);
    ty += 5;
  }
  const isCredit =
    String(invoice.invoice_type) === 'credit_note' || Number(invoice.credit_amount) > 0;
  const creditPaid =
    String(invoice.invoice_type) === 'credit_note' ? Number(invoice.credit_paid_to_invoice) || 0 : 0;
  if (creditPaid > 0.009) {
    // Credit note already counted as a payment on that month's invoice - show it.
    drawTotal('CREDIT AMOUNT', `LKR ${formatMoney(invoice.credit_amount)}`, ty);
    ty += 5;
    const applications = invoice.credit_note_payments?.length
      ? invoice.credit_note_payments
      : [{ target_invoice_no: invoice.linked_pre_invoice?.invoice_no || '', amount: creditPaid }];
    applications.forEach((a) => {
      drawTotal(`PAID TO INV ${a.target_invoice_no || ''}`.trim(), `- ${formatMoney(a.amount)}`, ty);
      ty += 5;
    });
    ty += 1;
    drawTotal('REMAINING CREDIT', `LKR ${formatMoney(invoice.credit_remaining)}`, ty, true);
  } else {
    drawTotal(
      isCredit ? 'TOTAL CREDIT' : 'BALANCE DUE',
      `LKR ${formatMoney(
        isCredit
          ? invoice.credit_note_basis === 'billed_minus_completed'
            ? invoice.total
            : invoice.credit_amount
          : invoice.balance_due ?? invoice.total
      )}`,
      ty,
      true
    );
  }

  y = Math.max(y + noticeLines.length * 3.5, ty) + 8;

  const taxRows = (invoice.tax_lines || []).map((t) => [
    t.tax_name || '',
    t.rate_percent != null ? `${Number(t.rate_percent).toFixed(2)}%` : '',
    formatMoney(t.tax_amount),
    formatMoney(t.net_amount),
  ]);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 76, 117);
  doc.text('TAX SUMMARY', margin, y);
  doc.setTextColor(0, 0, 0);
  y += 4;

  const [taxW0, taxW1, taxW2, taxW3] = splitTableWidths(tableWidth, [0.4, 0.15, 0.225, 0.225]);

  autoTable(doc, {
    head: [['', 'RATE', 'TAX', 'NET']],
    body: taxRows,
    startY: y,
    tableWidth,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [232, 244, 252], textColor: [15, 76, 117], fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: taxW0 },
      1: { halign: 'center', cellWidth: taxW1 },
      2: { halign: 'right', cellWidth: taxW2 },
      3: { halign: 'right', cellWidth: taxW3 },
    },
  });

  y = (doc.lastAutoTable?.finalY || y) + 6;

  if (vatNo) {
    doc.setFillColor(226, 232, 240);
    doc.rect(margin, y, pageWidth - margin * 2, 7, 'F');
    doc.setFontSize(8);
    doc.text(`VAT Registration No: ${vatNo}`, margin + 2, y + 5);
    y += 10;
  } else {
    y += 2;
  }

  // Keep thank-you / emergency on-page below content (avoid absolute bottom clip in viewers).
  const footerNeed = contactPhone ? 18 : 14;
  let footerY = y + 12;
  if (footerY + footerNeed > pageHeight - 8) {
    doc.addPage();
    footerY = margin + 10;
  } else {
    const pinned = pageHeight - (contactPhone ? 18 : 14);
    if (pinned >= footerY) footerY = pinned;
  }
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, footerY - 6, pageWidth - margin, footerY - 6);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text('Thank you for doing business with us.', pageWidth / 2, footerY, {
    align: 'center',
  });
  if (contactPhone) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(`Emergency contact: ${contactPhone}`, pageWidth / 2, footerY + 5, { align: 'center' });
  }

  const safeNo = String(invoice.invoice_no || 'invoice').replace(/[^\w-]+/g, '_');
  doc.save(`Tax_Invoice_${safeNo}.pdf`);
}

/**
 * Estate spraying statement PDF - for information only (not a tax invoice).
 * @param {object} statement
 */
export function downloadEstateStatementPdf(statement) {
  const doc = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const tableWidth = pageWidth - margin * 2;
  let y = 14;

  tryAddLogo(doc, margin, y, 28, 28);

  const stmtOrgRightX = pageWidth - margin;
  const stmtOrgAddr = statement.org_address_lines?.length
    ? statement.org_address_lines
    : addressLines(statement.org_address);
  const stmtContactPhone = invoiceContactPhone(statement);
  const stmtOrgDetails = [
    ...stmtOrgAddr,
    stmtContactPhone || null,
    statement.email ? String(statement.email) : null,
  ].filter(Boolean);
  const orgY = drawRightOrgBlock(
    doc,
    { title: statement.org_name || 'Organization', detailLines: stmtOrgDetails },
    stmtOrgRightX,
    y + 4
  );

  y = Math.max(y + 32, orgY + 4);

  doc.setFillColor(254, 243, 199);
  doc.setDrawColor(251, 191, 36);
  doc.roundedRect(margin, y, tableWidth, 12, 1, 1, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(146, 64, 14);
  doc.text('FOR INFORMATION ONLY - NOT A TAX INVOICE', margin + 3, y + 5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.text(
    'Estate spraying statement. Payment, if any, is against the plantation tax invoice only.',
    margin + 3,
    y + 9.5
  );
  doc.setTextColor(0, 0, 0);
  y += 18;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(15, 76, 117);
  doc.text('Estate spraying statement', margin, y);
  doc.setTextColor(0, 0, 0);
  y += 10;

  const partiesY = y;
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text('Plantation', margin, partiesY);
  doc.text('Estates', margin + 70, partiesY);
  doc.setFont('helvetica', 'normal');
  let rowY = partiesY + 5;
  if (statement.plantation_name) {
    doc.setFont('helvetica', 'bold');
    doc.text(String(statement.plantation_name), margin, rowY);
    doc.setFont('helvetica', 'normal');
    rowY += 4;
  }
  const estateNames = (statement.estate_names || []).filter(Boolean);
  estateNames.forEach((name, idx) => {
    doc.text(String(name), margin + 70, partiesY + 5 + idx * 4);
  });
  const metaY = partiesY;
  doc.setFont('helvetica', 'bold');
  doc.text('REF', pageWidth - margin - 52, metaY);
  doc.text('DATE', pageWidth - margin - 52, metaY + 5);
  doc.text('PERIOD', pageWidth - margin - 52, metaY + 10);
  doc.setFont('helvetica', 'normal');
  doc.text(String(statement.statement_ref || 'ESTATE-STMT'), pageWidth - margin, metaY, {
    align: 'right',
  });
  doc.text(formatDisplayDate(statement.statement_date), pageWidth - margin, metaY + 5, {
    align: 'right',
  });
  doc.text(
    `${formatDisplayDate(statement.period_start)} – ${formatDisplayDate(statement.period_end)}`,
    pageWidth - margin,
    metaY + 10,
    { align: 'right' }
  );

  y = Math.max(rowY, partiesY + 5 + estateNames.length * 4, metaY + 16) + 4;

  // Estate statement is not a pre-invoice — no Plans column (activity + description + Ha/rate/amount).
  const lineRows = buildInvoiceLineTableRows(statement.line_items, {
    showPlans: false,
    showDate: false,
  });
  const [lineW0, lineW1, lineW2, lineW3, lineW4] = splitTableWidths(
    tableWidth,
    [0.28, 0.3, 0.14, 0.14, 0.14]
  );

  autoTable(doc, {
    head: [['ACTIVITY', 'DESCRIPTION', 'Ha', 'Rate (per Ha)', 'AMOUNT']],
    body: lineRows,
    startY: y,
    tableWidth,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2, overflow: 'linebreak' },
    headStyles: {
      fillColor: [232, 244, 252],
      textColor: [15, 76, 117],
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: lineW0, halign: 'left' },
      1: { cellWidth: lineW1, halign: 'left' },
      2: { halign: 'right', cellWidth: lineW2 },
      3: { halign: 'right', cellWidth: lineW3 },
      4: { halign: 'right', cellWidth: lineW4 },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.row.index === lineRows.length - 1) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fillColor = [248, 250, 252];
      }
    },
  });

  y = (doc.lastAutoTable?.finalY || y) + 8;
  const colMid = pageWidth / 2;
  doc.setFontSize(7);
  const notice =
    'This estate statement summarises sprayed / billed hectares for the selected estates. It is issued for operational information only and is not a tax invoice. Payment is against the plantation tax invoice only.';
  const noticeLines = doc.splitTextToSize(notice, colMid - margin - 4);
  doc.text(noticeLines, margin, y);

  let ty = y;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('SUBTOTAL', colMid + 4, ty);
  doc.text(formatMoney(statement.subtotal), pageWidth - margin, ty, { align: 'right' });
  ty += 5;
  if (statement.tax_total != null && Number(statement.tax_total) > 0) {
    doc.text('TAX (indicative)', colMid + 4, ty);
    doc.text(formatMoney(statement.tax_total), pageWidth - margin, ty, { align: 'right' });
    ty += 5;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('TOTAL (indicative)', colMid + 4, ty);
  doc.text(formatMoney(statement.total ?? statement.subtotal), pageWidth - margin, ty, {
    align: 'right',
  });
  ty += 6;
  doc.setFontSize(9);
  doc.setTextColor(146, 64, 14);
  doc.text('STATUS: Not an invoice', colMid + 4, ty);
  doc.setTextColor(0, 0, 0);

  const afterY = Math.max(y + noticeLines.length * 3.5, ty);
  const stmtPhone = invoiceContactPhone(statement);
  let footerY = afterY + 12;
  if (footerY + (stmtPhone ? 18 : 14) > pageHeight - 8) {
    doc.addPage();
    footerY = margin + 10;
  } else {
    const pinned = pageHeight - (stmtPhone ? 18 : 14);
    if (pinned >= footerY) footerY = pinned;
  }
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, footerY - 6, pageWidth - margin, footerY - 6);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text('Estate statement · not a tax invoice', pageWidth / 2, footerY, { align: 'center' });
  if (stmtPhone) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(`Emergency contact: ${stmtPhone}`, pageWidth / 2, footerY + 5, { align: 'center' });
  }

  const plantation = String(statement.plantation_name || 'estate')
    .replace(/[^\w-]+/g, '_')
    .slice(0, 40);
  const period = String(statement.period_end || '').slice(0, 10);
  doc.save(`Estate_Statement_${plantation}_${period}.pdf`);
}
