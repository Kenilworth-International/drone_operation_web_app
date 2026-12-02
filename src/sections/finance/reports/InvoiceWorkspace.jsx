import React from 'react';
import { useSearchParams } from 'react-router-dom';
import PreInvoiceCreate from './PreInvoiceCreate';
import EstateSprayedAreaReport from './EstateSprayedAreaReport';
import InvoiceSendEmailPanel from './InvoiceSendEmailPanel';

const SUBTABS = [
  {
    id: 'plan',
    label: 'Plan invoice',
    hint: 'Next month (M+1)',
  },
  {
    id: 'settlement',
    label: 'Settlement / Credit note',
    hint: 'Prior month (M-1)',
  },
  {
    id: 'send',
    label: 'Send email',
    hint: 'Both docs together',
  },
];

const LEGACY_SUB = {
  pre: 'plan',
  final: 'settlement',
  email: 'send',
};

export default function InvoiceWorkspace({ onInvoicePreview }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const raw = searchParams.get('invoiceTab') || searchParams.get('sub');
  const mapped = LEGACY_SUB[raw] || raw;
  const active = SUBTABS.some((t) => t.id === mapped) ? mapped : 'plan';

  const setSub = (id) => {
    const next = new URLSearchParams(searchParams);
    if (id === 'plan') {
      next.delete('invoiceTab');
    } else {
      next.set('invoiceTab', id);
    }
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="invoice-workspace">
      <div className="invoice-workspace__subtabs" role="tablist" aria-label="Invoice actions">
        {SUBTABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active === tab.id}
            className={`invoice-workspace__subtab${
              active === tab.id ? ' invoice-workspace__subtab--active' : ''
            }`}
            onClick={() => setSub(tab.id)}
          >
            <span>{tab.label}</span>
            <small>{tab.hint}</small>
          </button>
        ))}
      </div>

      <div className="invoice-workspace__panel" role="tabpanel">
        {active === 'plan' ? (
          <PreInvoiceCreate
            onInvoicePreview={onInvoicePreview}
            defaultSendEmail={false}
            monthOffset={1}
            guideText="Create the next-month plan (pre) invoice here. Email both plan + settlement from the Send email tab after both exist."
          />
        ) : active === 'settlement' ? (
          <EstateSprayedAreaReport
            onInvoicePreview={onInvoicePreview}
            mode="settlement"
            monthOffset={-1}
            defaultSendEmail={false}
          />
        ) : (
          <InvoiceSendEmailPanel onInvoicePreview={onInvoicePreview} />
        )}
      </div>
    </div>
  );
}
