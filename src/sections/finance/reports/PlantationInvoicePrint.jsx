import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'react-toastify';
import '../../../styles/plantationInvoice.css';
import { COMPANY } from '../../../config/companyConstants';
import { downloadPlantationInvoicePdf } from './plantationInvoicePdfExport';
import {
  isBillableServiceLine,
  sumInvoiceLineHa,
  sumInvoiceLinePlans,
} from './plantationInvoiceFuelSurcharge';

const formatMoney = (n) =>
  Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const formatDisplayDate = (d) => {
  if (!d) return '-';
  const text = String(d).slice(0, 10);
  const [y, m, day] = text.split('-');
  if (!y || !m || !day) return text;
  return `${m}/${day}/${y}`;
};

/** Split stored address text into one line per segment (comma or newline separated). */
function formatAddressLines(text) {
  if (text == null || String(text).trim() === '') return [];
  return String(text)
    .split(/[,\n\r]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export default function PlantationInvoicePrint({ invoice, onClose, onBack, variant = 'preview' }) {
  const [pdfLoading, setPdfLoading] = useState(false);
  const isPreview = variant === 'preview';
  const handleBack = onBack || onClose;

  const handleCreatePdf = async () => {
    if (!invoice) return;
    setPdfLoading(true);
    try {
      downloadPlantationInvoicePdf(invoice);
      toast.success('PDF downloaded');
    } catch (err) {
      console.error(err);
      toast.error('Failed to create PDF');
    } finally {
      setPdfLoading(false);
    }
  };

  if (!invoice) return null;

  const logoSrc = `${process.env.PUBLIC_URL || ''}${invoice.logo_path || '/assets/images/kenilowrthlogoDark.png'}`;
  const billToLines = invoice.bill_to_lines?.length
    ? invoice.bill_to_lines
    : formatAddressLines(invoice.bill_to_address);
  const shipToLines = invoice.ship_to_lines?.length
    ? invoice.ship_to_lines
    : formatAddressLines(invoice.ship_to_address);
  const purchaserAddress = billToLines.length ? billToLines : shipToLines;
  // Some customers keep their TIN / VAT number inside the address; show it above the name.
  const purchaserTax = purchaserAddress.find((l) => /^(S?VAT|TIN)\b.*\d{6}/i.test(String(l).trim()));
  const purchaserLines = purchaserAddress.filter((l) => l !== purchaserTax);
  const isCreditNote = String(invoice.invoice_type || '') === 'credit_note';
  // Estate-based invoices are addressed to the estate, plantation shown underneath.
  const partyName = invoice.bill_to_name || invoice.plantation_name || '';
  const partySubLine = invoice.bill_to_name && invoice.plantation_name ? invoice.plantation_name : '';
  const orgLines = invoice.org_address_lines?.length
    ? invoice.org_address_lines
    : formatAddressLines(invoice.org_address);
  // From ICT Master Data → Invoice organization (BR / VAT / TIN) — not hardcoded.
  const govtUid = String(invoice.br || '').trim();
  const vatNo = String(invoice.vat_no || '').trim();
  const tinNo = String(invoice.tin_no || '').trim();
  // Plans column only for pre-invoices (not final / credit note).
  const showPlansCol = String(invoice.invoice_type || '') === 'pre';
  const contactPhone =
    COMPANY.emergencyContact || COMPANY.phone || invoice.telephone || '';

  return createPortal(
    <div
      className={`plantation-invoice-print-overlay plantation-invoice-print-portal${isPreview ? ' plantation-invoice-preview-popup' : ''}`}
      role="presentation"
      onClick={isPreview ? onClose : undefined}
    >
      <div
        className="plantation-invoice-preview-shell"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Invoice preview"
      >
        <div className="plantation-invoice-print-toolbar">
          <button type="button" className="plantation-invoice-btn plantation-invoice-btn-secondary" onClick={handleBack}>
            Back
          </button>
          <div className="plantation-invoice-print-toolbar-actions">
            <button
              type="button"
              className="plantation-invoice-btn plantation-invoice-btn-secondary"
              disabled={pdfLoading}
              onClick={() => void handleCreatePdf()}
            >
              {pdfLoading ? 'Creating PDF…' : 'Create PDF'}
            </button>
            <button type="button" className="plantation-invoice-btn plantation-invoice-btn-primary" onClick={() => window.print()}>
              Print
            </button>
            <button type="button" className="plantation-invoice-btn plantation-invoice-btn-secondary" onClick={onClose}>
              Close
            </button>
          </div>
        </div>

        <article className="plantation-invoice-document">
        <div className="plantation-invoice-doc-main">
        <header className="plantation-invoice-doc-header">
          <div className="plantation-invoice-doc-logo">
            <img src={logoSrc} alt="Kenilworth International" />
          </div>
          <div className="plantation-invoice-doc-org">
            <strong>{invoice.org_name}</strong>
            {orgLines.map((line, idx) => (
              <span key={`org-addr-${idx}`} className="address-line">
                {line}
              </span>
            ))}
            {contactPhone ? (
              <span className="address-line">{contactPhone}</span>
            ) : null}
            {invoice.email ? <span className="address-line">{invoice.email}</span> : null}
            {govtUid ? <span className="address-line">Govt. UID: {govtUid}</span> : null}
            {tinNo ? <span className="address-line">TIN: {tinNo}</span> : null}
            {vatNo ? <span className="address-line">VAT Registration No: {vatNo}</span> : null}
          </div>
        </header>

        <h1 className="plantation-invoice-doc-title plantation-invoice-doc-title--centered">
          {String(invoice.invoice_type || '') === 'pre'
            ? 'Tax Invoice'
            : String(invoice.invoice_type || '') === 'credit_note'
              ? 'Credit Note'
              : Number(invoice.prepaid_applied) > 0 || Number(invoice.prior_credit_applied) > 0
                ? 'Settlement Invoice'
                : 'Settlement Invoice'}
        </h1>

        <div className="plantation-invoice-doc-parties plantation-invoice-doc-parties--supplier">
          <div className="plantation-invoice-doc-ref">
            <span>{isCreditNote ? 'Date of Credit Note:' : 'Date of Invoice:'}</span>
            <span>{formatDisplayDate(invoice.invoice_date)}</span>
          </div>
          <div className="plantation-invoice-doc-ref">
            <span>{isCreditNote ? 'CREDIT NOTE NO:' : 'INVOICE NO:'}</span>
            <span>{invoice.invoice_no}</span>
          </div>
          <div>
            <h5>Supplier</h5>
            {tinNo ? <span className="address-line">TIN: {tinNo}</span> : null}
            {invoice.org_name ? (
              <span className="plantation-invoice-party-name">{invoice.org_name}</span>
            ) : null}
            {orgLines.map((line, idx) => (
              <span key={`supplier-${idx}-${line}`} className="address-line">
                {line}
              </span>
            ))}
            {contactPhone ? <span className="address-line">{contactPhone}</span> : null}
          </div>
          <div>
            <h5>Purchaser</h5>
            {purchaserTax ? <span className="address-line">{purchaserTax}</span> : null}
            {partyName ? <span className="plantation-invoice-party-name">{partyName}</span> : null}
            {partySubLine ? <span className="address-line plantation-invoice-party-sub">{partySubLine}</span> : null}
            {purchaserLines.map((line, idx) => (
              <span key={`purchaser-${idx}-${line}`} className="address-line">
                {line}
              </span>
            ))}
          </div>
        </div>

        <table className={`plantation-invoice-doc-table ${showPlansCol ? 'plantation-invoice-doc-table--pre' : 'plantation-invoice-doc-table--settle'}`}>
          <colgroup>
            {!showPlansCol ? <col className="col-date" /> : null}
            <col className="col-activity" />
            <col className="col-desc" />
            {showPlansCol ? <col className="col-plans" /> : null}
            <col className="col-ha" />
            <col className="col-rate" />
            <col className="col-amount" />
          </colgroup>
          <thead>
            <tr>
              {!showPlansCol ? <th className="col-date">DATE</th> : null}
              <th className="col-activity">ACTIVITY</th>
              <th className="col-desc">DESCRIPTION</th>
              {showPlansCol ? <th className="col-num col-plans">PLANS</th> : null}
              <th className="col-num col-ha">Ha</th>
              <th className="col-num col-rate">RATE</th>
              <th className="col-num col-amount">AMOUNT</th>
            </tr>
          </thead>
          <tbody>
            {(invoice.line_items || []).map((row, idx) => {
              const isFuel = row.line_type === 'fuel_surcharge';
              return (
                <tr key={idx}>
                  {!showPlansCol ? (
                    <td className="col-date">
                      {formatDisplayDate(row.date || invoice.invoice_date)}
                    </td>
                  ) : null}
                  <td className="col-activity">
                    <div className="activity-name">{row.activity}</div>
                  </td>
                  <td className="col-desc">
                    <div style={{ fontSize: 12, color: '#64748b' }}>{row.description}</div>
                  </td>
                  {showPlansCol ? (
                    <td className="col-num col-plans">
                      {isFuel || !isBillableServiceLine(row)
                        ? '—'
                        : row.plan_count != null
                          ? Number(row.plan_count)
                          : '—'}
                    </td>
                  ) : null}
                  <td className="col-num col-ha">{formatMoney(row.qty)}</td>
                  <td className="col-num col-rate">{formatMoney(row.rate)}</td>
                  <td className="col-num col-amount">{formatMoney(row.amount)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              {!showPlansCol ? <td className="col-date" /> : null}
              <td className="col-activity">Total</td>
              <td className="col-desc" />
              {showPlansCol ? <td className="col-num col-plans">{sumInvoiceLinePlans(invoice.line_items)}</td> : null}
              <td className="col-num col-ha">{formatMoney(sumInvoiceLineHa(invoice.line_items))}</td>
              <td className="col-num col-rate" />
              <td className="col-num col-amount">{formatMoney(invoice.subtotal)}</td>
            </tr>
          </tfoot>
        </table>

        <div className="plantation-invoice-doc-bottom">
          <div className="plantation-invoice-doc-bottom-row">
            <div className="plantation-invoice-payment-notice">
              <p>
                Draw your al payments to Kenilworth International Lanka (Pvt) Ltd(KWIL) only. company wil not liable
                for any payments to not reached under KWIL Any discrepancy kindly inform to the
                &quot;finance@kenilworthinternational.com&quot; with in 07 days from the date mentioned above. We wil
                not accept any complains after the due date. This is a computer guaranteed invoice hence no signature
                required.
              </p>
            </div>
            <div className="plantation-invoice-doc-summary-box">
              <div>
                <span>SUBTOTAL</span>
                <span>{formatMoney(invoice.subtotal)}</span>
              </div>
              <div>
                <span>TAX</span>
                <span>{formatMoney(invoice.tax_total)}</span>
              </div>
              <div className="summary-total-row">
                <span>TOTAL</span>
                <span>{formatMoney(invoice.total)}</span>
              </div>
              {Number(invoice.amount_paid) > 0 ? (
                <div>
                  <span>AMOUNT PAID</span>
                  <span>{formatMoney(invoice.amount_paid)}</span>
                </div>
              ) : null}
              {String(invoice.invoice_type) !== 'credit_note' && Number(invoice.prepaid_applied) > 0 ? (
                <div>
                  <span>PREPAID APPLIED</span>
                  <span>{formatMoney(invoice.prepaid_applied)}</span>
                </div>
              ) : null}
              {String(invoice.invoice_type) !== 'credit_note' && Number(invoice.prior_credit_applied) > 0 ? (
                <div>
                  <span>M-2 CREDIT APPLIED</span>
                  <span>{formatMoney(invoice.prior_credit_applied)}</span>
                </div>
              ) : null}
              {String(invoice.invoice_type) === 'credit_note' &&
              Number(invoice.credit_paid_to_invoice) > 0 ? (
                <>
                  <div>
                    <span>CREDIT AMOUNT</span>
                    <span>{formatMoney(invoice.credit_amount)}</span>
                  </div>
                  {(invoice.credit_note_payments?.length
                    ? invoice.credit_note_payments
                    : [
                        {
                          id: 'linked',
                          target_invoice_no: invoice.linked_pre_invoice?.invoice_no || '',
                          amount: invoice.credit_paid_to_invoice,
                        },
                      ]
                  ).map((a) => (
                    <div key={a.id}>
                      <span>PAID TO INV {a.target_invoice_no}</span>
                      <span>- {formatMoney(a.amount)}</span>
                    </div>
                  ))}
                </>
              ) : null}
              <div className="total-line">
                <span>
                  {String(invoice.invoice_type) === 'credit_note' &&
                  Number(invoice.credit_paid_to_invoice) > 0
                    ? 'REMAINING CREDIT'
                    : String(invoice.invoice_type) === 'credit_note' || Number(invoice.credit_amount) > 0
                      ? 'TOTAL CREDIT'
                      : 'BALANCE DUE'}
                </span>
                <span className="balance-due-amount">
                  LKR{' '}
                  {formatMoney(
                    String(invoice.invoice_type) === 'credit_note' &&
                      Number(invoice.credit_paid_to_invoice) > 0
                      ? invoice.credit_remaining
                      : String(invoice.invoice_type) === 'credit_note' || Number(invoice.credit_amount) > 0
                        ? invoice.credit_note_basis === 'billed_minus_completed'
                          ? invoice.total
                          : invoice.credit_amount
                        : invoice.balance_due ?? invoice.total
                  )}
                </span>
              </div>
            </div>
          </div>

          <section className="plantation-invoice-tax-summary">
            <h4>TAX SUMMARY</h4>
            <table>
              <thead>
                <tr>
                  <th />
                  <th>RATE</th>
                  <th>TAX</th>
                  <th>NET</th>
                </tr>
              </thead>
              <tbody>
                {(invoice.tax_lines || []).map((t) => (
                  <tr key={t.tax_type_id || t.tax_name}>
                    <td>{t.tax_name}</td>
                    <td>
                      {t.rate_percent != null && t.rate_percent !== ''
                        ? `${Number(t.rate_percent).toFixed(2)}%`
                        : ''}
                    </td>
                    <td>{formatMoney(t.tax_amount)}</td>
                    <td>{formatMoney(t.net_amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {vatNo ? (
              <div className="plantation-invoice-vat-bar">VAT Registration No: {vatNo}</div>
            ) : null}
          </section>
        </div>
        </div>

        <footer className="plantation-invoice-doc-footer">
          <span>Thank you for doing business with us.</span>
          {contactPhone ? (
            <span className="plantation-invoice-doc-footer-stamp">
              Emergency contact: {contactPhone}
            </span>
          ) : null}
        </footer>
        </article>
      </div>
    </div>,
    document.body
  );
}
