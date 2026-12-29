import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { nodeBackendBaseQuery } from '../../../api/services NodeJs/nodeBackendConfig';
import '../../../styles/plantationInvoice.css';
import { invoicePurchaserDetails, samePurchaserAddress, withPurchaserAddress } from './invoicePurchaser';

const post = async (url, body) => {
  const result = await nodeBackendBaseQuery({ url, method: 'POST', body }, {}, {});
  if (result.error) throw result.error;
  return result.data?.data || null;
};

/** Address a new invoice for this customer would get now (same rule as invoice creation). */
async function loadCurrentAddress(invoice) {
  const estateIds = Array.isArray(invoice.estate_ids) ? invoice.estate_ids : [];
  if (invoice.bill_to_name) {
    if (estateIds.length !== 1) return '';
    const estates = await post('/api/mapping-hierarchy/estates', {});
    const estate = (Array.isArray(estates) ? estates : []).find((e) => Number(e.id) === Number(estateIds[0]));
    if (!estate) return '';
    const own = String(estate.address || '').trim();
    if (own) return own;
  }
  const customer = await post('/api/mapping-hierarchy/plantations/view', { id: invoice.plantation_id });
  return String(customer?.bill_to_address || '').trim();
}

function AddressOption({ title, hint, invoice, action, onChoose }) {
  const { taxLine, lines } = invoicePurchaserDetails(invoice);
  const name = invoice.bill_to_name || invoice.plantation_name;
  return (
    <section className="invoice-address-option">
      <h4>{title}</h4>
      <small>{hint}</small>
      <div className="invoice-address-option-body">
        {taxLine ? <span>{taxLine}</span> : null}
        {name ? <strong>{name}</strong> : null}
        {invoice.bill_to_name && invoice.plantation_name ? <em>{invoice.plantation_name}</em> : null}
        {lines.map((line, idx) => (
          <span key={`${idx}-${line}`}>{line}</span>
        ))}
        {!taxLine && !lines.length ? <em>No address was saved</em> : null}
      </div>
      <button type="button" className="plantation-invoice-btn plantation-invoice-btn-primary" onClick={onChoose}>
        {action}
      </button>
    </section>
  );
}

/**
 * Before opening an existing invoice, ask which purchaser address to print
 * when the customer's address has changed since the invoice was created.
 * chooseAddress resolves to the invoice to show, or null when cancelled.
 */
export default function useInvoiceAddressChoice() {
  const [pending, setPending] = useState(null);
  const pendingRef = useRef(null);
  const busyRef = useRef(false);

  const finish = useCallback((value) => {
    const current = pendingRef.current;
    pendingRef.current = null;
    busyRef.current = false;
    setPending(null);
    current?.resolve(value);
  }, []);

  useEffect(
    () => () => {
      pendingRef.current?.resolve(null);
      pendingRef.current = null;
    },
    []
  );

  useEffect(() => {
    if (!pending) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') finish(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pending, finish]);

  const chooseAddress = useCallback(async (invoice) => {
    if (!invoice?.plantation_id) return invoice;
    if (busyRef.current) return null;
    busyRef.current = true;
    let updated = null;
    try {
      const address = await loadCurrentAddress(invoice);
      if (address) updated = withPurchaserAddress(invoice, address);
    } catch {
      updated = null;
    }
    if (!updated || samePurchaserAddress(invoice, updated)) {
      busyRef.current = false;
      return invoice;
    }
    return new Promise((resolve) => {
      pendingRef.current = { invoice, updated, resolve };
      setPending(pendingRef.current);
    });
  }, []);

  const addressChoiceModal = pending
    ? createPortal(
        <div className="plantation-invoice-modal-overlay" role="presentation" onClick={() => finish(null)}>
          <div
            className="plantation-invoice-modal invoice-address-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="invoice-address-title"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="plantation-invoice-modal-header">
              <div>
                <h3 id="invoice-address-title" style={{ margin: 0 }}>
                  Choose purchaser address
                </h3>
                <small className="invoice-address-sub">
                  The customer address has changed since {pending.invoice.invoice_no} was created.
                </small>
              </div>
              <button
                type="button"
                className="plantation-invoice-modal-close"
                onClick={() => finish(null)}
                aria-label="Close"
              >
                ×
              </button>
            </header>
            <div className="plantation-invoice-modal-body">
              <div className="invoice-address-options">
                <AddressOption
                  title="Original address"
                  hint="Saved when the document was created"
                  invoice={pending.invoice}
                  action="Use original address"
                  onChoose={() => finish(pending.invoice)}
                />
                <AddressOption
                  title="Current address"
                  hint="As it is now in the customer record"
                  invoice={pending.updated}
                  action="Use current address"
                  onChoose={() => finish(pending.updated)}
                />
              </div>
              <p className="invoice-address-note">
                This only affects the document you are opening. The saved record is not changed.
              </p>
            </div>
            <footer className="plantation-invoice-modal-footer">
              <button
                type="button"
                className="plantation-invoice-btn plantation-invoice-btn-secondary"
                onClick={() => finish(null)}
              >
                Cancel
              </button>
            </footer>
          </div>
        </div>,
        document.body
      )
    : null;

  return { chooseAddress, addressChoiceModal };
}
