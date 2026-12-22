import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx-js-style';
import { COMPANY } from '../../../config/companyConstants';

export const LEDGER_HEADERS = ['Date', 'Description', 'Details', 'Invoice', 'Payments / Credit Notes', 'Balance'];

export const formatLedgerMoney = (n) => {
  const v = Number(n || 0);
  const s = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return v < -0.004 ? `(${s})` : s;
};

export const formatDotDate = (ymd) => {
  const m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
};

/** Sri Lanka financial year (April - March) for a YYYY-MM-DD date. */
export const financialYearLabel = (ymd) => {
  const [y, m] = String(ymd || '').split('-').map(Number);
  if (!y || !m) return '';
  return m >= 4 ? `${y}/${y + 1}` : `${y - 1}/${y}`;
};

/**
 * Flatten the ledger into display rows. `kind` drives styling:
 * opening | month | sub | entry | empty | close | total
 */
export function buildLedgerRows(ledger) {
  if (!ledger) return [];
  const rows = [];
  rows.push({
    kind: 'opening',
    description: `Opening balance as at ${formatDotDate(ledger.as_of)} (A/C 1030)`,
    details: ledger.opening_balance_set ? '' : 'Not set',
    balance: ledger.opening_balance,
  });
  for (const month of ledger.months || []) {
    rows.push({ kind: 'month', description: `Opening Balance - ${month.label}`, balance: month.opening_balance });
    if (!month.entries?.length) {
      rows.push({ kind: 'empty', description: 'No transactions', balance: month.opening_balance });
    }
    for (const e of month.entries || []) {
      for (const sub of e.sub_lines || []) {
        rows.push({
          kind: 'sub',
          description: sub.label,
          details: Number(sub.value).toLocaleString('en-US', { maximumFractionDigits: 2 }),
        });
      }
      rows.push({
        kind: 'entry',
        entryKind: e.kind,
        date: e.date,
        description: e.description,
        details: e.details || '',
        debit: e.debit > 0 ? e.debit : null,
        credit: e.credit > 0 ? e.credit : null,
        balance: e.balance,
      });
    }
    rows.push({
      kind: 'close',
      description: `Closing balance as at ${formatDotDate(month.closing_date)}`,
      balance: month.closing_balance,
    });
  }
  rows.push({
    kind: 'total',
    description: `Total Due Amount - as at ${formatDotDate(ledger.end_date)}`,
    debit: ledger.total_debit,
    credit: ledger.total_credit,
    balance: ledger.closing_balance,
  });
  return rows;
}

/** Estate-based ledgers are titled "ESTATE - PLANTATION". */
function ledgerTitle(ledger) {
  const plantation = String(ledger?.plantation?.name || '');
  const estate = String(ledger?.estate?.name || '');
  return (estate ? `${estate} - ${plantation}` : plantation).toUpperCase();
}

function fileBase(ledger) {
  const name = String(ledgerTitle(ledger) || 'Plantation').replace(/[^A-Za-z0-9]+/g, '_');
  return `Ledger_${name}_${ledger?.end_date || ''}`;
}

/* ----------------------------------------------------------------- Excel */

const XL_BORDER = {
  top: { style: 'thin', color: { rgb: 'CBD5E1' } },
  bottom: { style: 'thin', color: { rgb: 'CBD5E1' } },
  left: { style: 'thin', color: { rgb: 'CBD5E1' } },
  right: { style: 'thin', color: { rgb: 'CBD5E1' } },
};

const XL_FILL = {
  opening: 'DBEAFE',
  month: 'E0F2FE',
  close: 'F1F5F9',
  total: 'FEF08A',
};

export function downloadLedgerExcel(ledger) {
  const rows = buildLedgerRows(ledger);
  const name = ledgerTitle(ledger);
  const title = [
    [COMPANY.name || 'Kenilworth International'],
    [name],
    [`FINANCIAL YEAR ${financialYearLabel(ledger.end_date)}`],
    ['LEDGER BALANCE'],
    [`Period ${formatDotDate(ledger.as_of)} - ${formatDotDate(ledger.end_date)}`],
    [],
  ];
  const headerRow = title.length;
  const aoa = [...title, LEDGER_HEADERS];
  rows.forEach((r) => {
    aoa.push([
      r.date ? formatDotDate(r.date) : '',
      r.kind === 'sub' ? `   ${r.description}` : r.description,
      r.details ?? '',
      r.debit != null ? Number(r.debit) : '',
      r.credit != null ? Number(r.credit) : '',
      r.balance != null ? Number(r.balance) : '',
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [{ wch: 12 }, { wch: 58 }, { wch: 30 }, { wch: 16 }, { wch: 22 }, { wch: 18 }];
  ws['!merges'] = title.slice(0, 5).map((_, r) => ({ s: { r, c: 0 }, e: { r, c: 5 } }));

  for (let r = 0; r < 5; r += 1) {
    const addr = XLSX.utils.encode_cell({ r, c: 0 });
    if (!ws[addr]) continue;
    ws[addr].s = {
      font: { bold: true, italic: r > 0 && r < 4, sz: r === 1 ? 14 : r === 0 ? 12 : 11, color: { rgb: '0F4C75' } },
      alignment: { horizontal: 'center' },
    };
  }
  LEDGER_HEADERS.forEach((_, c) => {
    const addr = XLSX.utils.encode_cell({ r: headerRow, c });
    ws[addr].s = {
      font: { bold: true, color: { rgb: 'FFFFFF' } },
      fill: { fgColor: { rgb: '0F4C75' } },
      alignment: { horizontal: c >= 3 ? 'right' : 'left', vertical: 'center', wrapText: true },
      border: XL_BORDER,
    };
  });
  rows.forEach((row, i) => {
    const r = headerRow + 1 + i;
    const bold = ['opening', 'month', 'close', 'total'].includes(row.kind);
    for (let c = 0; c < LEDGER_HEADERS.length; c += 1) {
      const addr = XLSX.utils.encode_cell({ r, c });
      if (!ws[addr]) ws[addr] = { t: 's', v: '' };
      const style = {
        font: {
          bold,
          italic: row.kind === 'sub' || row.kind === 'empty',
          color: { rgb: row.kind === 'sub' || row.kind === 'empty' ? '64748B' : '0F172A' },
        },
        alignment: { horizontal: c >= 3 ? 'right' : 'left', vertical: 'center' },
        border: XL_BORDER,
      };
      if (XL_FILL[row.kind]) style.fill = { fgColor: { rgb: XL_FILL[row.kind] } };
      if (c >= 3 && typeof ws[addr].v === 'number') ws[addr].z = '#,##0.00;(#,##0.00)';
      ws[addr].s = style;
    }
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Ledger');
  XLSX.writeFile(wb, `${fileBase(ledger)}.xlsx`);
}

/* ------------------------------------------------------------------- PDF */

async function loadLogoDataUrl() {
  try {
    const url = `${window.location.origin}${process.env.PUBLIC_URL || ''}/assets/images/kenilowrthlogoDark.png`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

const PDF_FILL = {
  opening: [219, 234, 254],
  month: [224, 242, 254],
  close: [241, 245, 249],
  total: [254, 240, 138],
};

export async function downloadLedgerPdf(ledger) {
  const rows = buildLedgerRows(ledger);
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;
  const logo = await loadLogoDataUrl();
  const plantationName = ledgerTitle(ledger);

  const drawHeader = () => {
    if (logo) {
      try {
        doc.addImage(logo, 'PNG', margin, 8, 24, 24);
      } catch {
        /* logo optional */
      }
    }
    doc.setTextColor(15, 76, 117);
    doc.setFont('helvetica', 'bolditalic');
    doc.setFontSize(14);
    doc.text(plantationName, pageWidth / 2 + 10, 14, { align: 'center' });
    doc.setFontSize(11);
    doc.text(`FINANCIAL YEAR ${financialYearLabel(ledger.end_date)}`, pageWidth / 2 + 10, 20, { align: 'center' });
    doc.text('LEDGER BALANCE', pageWidth / 2 + 10, 26, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Period ${formatDotDate(ledger.as_of)} - ${formatDotDate(ledger.end_date)}`,
      pageWidth - margin,
      31,
      { align: 'right' }
    );
    doc.setDrawColor(15, 76, 117);
    doc.setLineWidth(0.5);
    doc.line(margin, 34, pageWidth - margin, 34);
    doc.setTextColor(0, 0, 0);
  };

  const body = rows.map((r) => [
    r.date ? formatDotDate(r.date) : '',
    r.kind === 'sub' ? `    ${r.description}` : r.description,
    r.details ?? '',
    r.debit != null ? formatLedgerMoney(r.debit) : '',
    r.credit != null ? formatLedgerMoney(r.credit) : '',
    r.balance != null ? formatLedgerMoney(r.balance) : '',
  ]);

  autoTable(doc, {
    head: [LEDGER_HEADERS],
    body,
    startY: 38,
    margin: { left: margin, right: margin, top: 38, bottom: 16 },
    theme: 'grid',
    styles: { fontSize: 7.5, cellPadding: 1.6, lineColor: [203, 213, 225], lineWidth: 0.1, overflow: 'linebreak' },
    headStyles: { fillColor: [15, 76, 117], textColor: 255, fontStyle: 'bold', halign: 'center' },
    columnStyles: {
      0: { cellWidth: 17 },
      1: { cellWidth: 64 },
      2: { cellWidth: 30 },
      3: { cellWidth: 22, halign: 'right' },
      4: { cellWidth: 25, halign: 'right' },
      5: { cellWidth: 'auto', halign: 'right' },
    },
    didParseCell: (data) => {
      if (data.section !== 'body') return;
      const row = rows[data.row.index];
      if (!row) return;
      if (PDF_FILL[row.kind]) data.cell.styles.fillColor = PDF_FILL[row.kind];
      if (['opening', 'month', 'close', 'total'].includes(row.kind)) data.cell.styles.fontStyle = 'bold';
      if (row.kind === 'sub' || row.kind === 'empty') {
        data.cell.styles.fontStyle = 'italic';
        data.cell.styles.textColor = [100, 116, 139];
      }
      if (row.kind === 'total') data.cell.styles.fontSize = 8.5;
    },
    didDrawPage: () => {
      drawHeader();
      const page = doc.internal.getCurrentPageInfo().pageNumber;
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `${COMPANY.name || 'Kenilworth International'} · Generated ${formatDotDate(new Date().toISOString())}`,
        margin,
        pageHeight - 8
      );
      doc.text(`Page ${page}`, pageWidth - margin, pageHeight - 8, { align: 'right' });
      doc.setTextColor(0, 0, 0);
    },
  });

  doc.save(`${fileBase(ledger)}.pdf`);
}
