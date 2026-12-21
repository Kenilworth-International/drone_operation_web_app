import React, { useMemo, useState } from 'react';
import {
  useGetPaymentMethodsQuery,
  useCreatePaymentMethodMutation,
  useUpdatePaymentMethodMutation,
} from '../../../api/services NodeJs/paymentMethodsApi';

/**
 * ICT master: payment methods used by Finance > Invoice payments (payment_methods).
 * The code (e.g. bank_transfer) is generated once from the name and never changes,
 * because it is stored on recorded payments.
 */
export default function PaymentMethodsMasterPanel({ onMessage }) {
  const { data: rowsRaw = [], refetch, isLoading } = useGetPaymentMethodsQuery({
    include_inactive: true,
  });
  const [createMethod] = useCreatePaymentMethodMutation();
  const [updateMethod] = useUpdatePaymentMethodMutation();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [draftLabel, setDraftLabel] = useState('');
  const [draftActivated, setDraftActivated] = useState('1');
  const [saving, setSaving] = useState(false);

  const rows = useMemo(() => (Array.isArray(rowsRaw) ? rowsRaw : []), [rowsRaw]);

  const closeModal = () => {
    setModalOpen(false);
    setEditing(null);
    setDraftLabel('');
    setDraftActivated('1');
  };

  const openAdd = () => {
    setEditing(null);
    setDraftLabel('');
    setDraftActivated('1');
    setModalOpen(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    setDraftLabel(row.label || '');
    setDraftActivated(String(Number(row.activated) === 0 ? 0 : 1));
    setModalOpen(true);
  };

  const save = async () => {
    const label = String(draftLabel || '').trim();
    if (!label) {
      onMessage?.({ type: 'error', text: 'Payment method name is required.' });
      return;
    }
    setSaving(true);
    try {
      if (editing?.id) {
        await updateMethod({
          id: editing.id,
          label,
          activated: Number(draftActivated) === 0 ? 0 : 1,
        }).unwrap();
        onMessage?.({ type: 'success', text: 'Payment method updated.' });
      } else {
        await createMethod({ label, activated: 1 }).unwrap();
        onMessage?.({ type: 'success', text: 'Payment method added.' });
      }
      await refetch();
      closeModal();
    } catch (err) {
      onMessage?.({
        type: 'error',
        text: err?.data?.message || err?.error || err?.message || 'Save failed',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="vehicle-admin-card-master-data">
      <div className="master-data-chemicals-head-master-data">
        <div className="master-data-chemicals-head-text-master-data">
          <h3>Payment Methods</h3>
          <p className="vehicle-master-note-master-data">
            Methods offered when recording invoice payments in Finance (`payment_methods`).
            Deactivate a method to hide it from new payments; past payments keep their method.
          </p>
        </div>
        <button
          type="button"
          className="btn-submit-master-data master-data-chemicals-add-btn-master-data"
          onClick={openAdd}
        >
          Add payment method
        </button>
      </div>

      <div className="vehicle-table-wrap-master-data" style={{ marginTop: 12 }}>
        {isLoading ? (
          <p className="vehicle-master-note-master-data">Loading…</p>
        ) : (
          <table className="vehicle-table-master-data">
            <thead>
              <tr>
                <th>ID</th>
                <th>Name</th>
                <th>Code</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={5}>No payment methods yet.</td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.id || row.code}>
                    <td>{row.id || '-'}</td>
                    <td>{row.label}</td>
                    <td>{row.code}</td>
                    <td>
                      <span
                        className={
                          Number(row.activated) === 1
                            ? 'status-chip-master-data active-master-data ictmdx-status-chip ictmdx-status-chip--active'
                            : 'status-chip-master-data inactive-master-data ictmdx-status-chip ictmdx-status-chip--inactive'
                        }
                      >
                        {Number(row.activated) === 1 ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td>
                      {row.id ? (
                        <button
                          type="button"
                          className="action-btn-master-data neutral-master-data"
                          onClick={() => openEdit(row)}
                        >
                          Edit
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>

      {modalOpen ? (
        <div className="update-popup-overlay-master-data" role="presentation" onClick={closeModal}>
          <div
            className="update-popup-card-master-data"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <h3>{editing ? 'Edit payment method' : 'Add payment method'}</h3>
            <div className="master-edit-grid-2col-master-data">
              <div className="master-edit-field-master-data master-edit-field-span2-master-data">
                <label htmlFor="payment-method-name">Name</label>
                <input
                  id="payment-method-name"
                  className="master-edit-input-master-data"
                  value={draftLabel}
                  onChange={(e) => setDraftLabel(e.target.value)}
                  placeholder="e.g. Online / QR"
                  autoComplete="off"
                />
              </div>
              {editing ? (
                <>
                  <div className="master-edit-field-master-data master-edit-field-span2-master-data">
                    <label htmlFor="payment-method-code">Code (fixed)</label>
                    <input
                      id="payment-method-code"
                      className="master-edit-input-master-data"
                      value={editing.code || ''}
                      disabled
                    />
                  </div>
                  <div className="master-edit-field-master-data master-edit-field-span2-master-data">
                    <label htmlFor="payment-method-status">Status</label>
                    <select
                      id="payment-method-status"
                      className="master-edit-input-master-data"
                      value={draftActivated}
                      onChange={(e) => setDraftActivated(e.target.value)}
                    >
                      <option value="1">Active</option>
                      <option value="0">Inactive</option>
                    </select>
                  </div>
                </>
              ) : null}
            </div>
            <div className="update-popup-actions-master-data">
              <button type="button" className="btn-search-master-data" onClick={closeModal}>
                Cancel
              </button>
              <button
                type="button"
                className="btn-submit-master-data"
                onClick={save}
                disabled={saving}
              >
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
