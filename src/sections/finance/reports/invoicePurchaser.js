/** Purchaser block for invoices / credit notes. Mirrors plantationInvoicePdfService.js. */

// Customers keep their TIN / VAT number as a line inside the bill-to address.
const TAX_LINE_RE = /^(S?VAT|T\.?I\.?N)\b.*\d{6}/i;

const splitAddress = (text) =>
  String(text ?? '')
    .split(/[,\n\r]+/)
    .map((part) => part.trim())
    .filter(Boolean);

const nameKey = (text) =>
  String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

const isTaxLine = (line) => TAX_LINE_RE.test(String(line ?? '').trim());

/** Copy of the invoice shown with another address. The saved invoice is untouched. */
export function withPurchaserAddress(invoice, address) {
  return { ...invoice, bill_to_address: address, bill_to_lines: splitAddress(address) };
}

/** Compares what would be printed, ignoring comma / line-break / spacing differences. */
export function samePurchaserAddress(a, b) {
  const key = (invoice) => {
    const { taxLine, lines } = invoicePurchaserDetails(invoice);
    return [taxLine, ...lines].map((l) => String(l).replace(/\s+/g, ' ').trim()).join('\n');
  };
  return key(a) === key(b);
}

/** @returns {{ taxLine: string, lines: string[] }} */
export function invoicePurchaserDetails(invoice) {
  const bill = invoice.bill_to_lines?.length ? invoice.bill_to_lines : splitAddress(invoice.bill_to_address);
  const address = bill.length
    ? bill
    : invoice.ship_to_lines?.length
      ? invoice.ship_to_lines
      : splitAddress(invoice.ship_to_address);
  const savedTax = address.find(isTaxLine);
  const names = [invoice.bill_to_name, invoice.plantation_name].map(nameKey).filter(Boolean);
  return {
    taxLine: savedTax || '',
    // Drop a repeated company name; it is already printed in bold.
    lines: address.filter((line) => line !== savedTax && !names.includes(nameKey(line))),
  };
}
