import React from 'react';

const OPTIONS = [
  { value: 'actual', label: 'Actual date', hint: 'When the invoice was issued or the payment was made' },
  { value: 'scheduled', label: 'Scheduled date', hint: 'The plan or billing month the amount is for' },
];

export const dateBasisFromSearch = (search) =>
  new URLSearchParams(search || '').get('basis') === 'actual' ? 'actual' : 'scheduled';

export const dateBasisLabel = (basis) => OPTIONS.find((o) => o.value === basis)?.label || '';

export function DateBasisUnsupported({ data }) {
  if (!data || data.date_basis) return null;
  return (
    <div className="fd-error" role="status">
      The date view switch is not available on the server yet. These figures use the previous method: billed by
      period, paid by payment date.
    </div>
  );
}

export default function DateBasisToggle({ value, onChange }) {
  return (
    <div className="fd-basis" role="group" aria-label="Date view">
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          className={value === o.value ? 'is-active' : ''}
          aria-pressed={value === o.value}
          title={o.hint}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
