import React, { useEffect, useState } from 'react';
import { FaPlus, FaSave, FaTrash } from 'react-icons/fa';
import { toast } from 'react-toastify';
import {
  useListPlantationBillContactsQuery,
  useCreatePlantationBillContactMutation,
  useUpdatePlantationBillContactMutation,
  useDeletePlantationBillContactMutation,
  useListEstateBillContactsQuery,
  useCreateEstateBillContactMutation,
  useUpdateEstateBillContactMutation,
  useDeleteEstateBillContactMutation,
  useListEstatesForPlantationBillQuery,
  useGetEstateBillDetailQuery,
  useUpdateEstateBillProfileMutation,
} from '../../../api/services NodeJs/billContactsApi';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/i;

const EMPTY_DRAFT = { fullName: '', position: '', email: '', billEnabled: true };

function ContactRows({
  contacts,
  saving,
  onSave,
  onDelete,
  onToggleBill,
}) {
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [error, setError] = useState('');

  const add = async (e) => {
    e.preventDefault();
    const email = String(draft.email || '')
      .trim()
      .toLowerCase();
    if (!email || !EMAIL_RE.test(email)) {
      setError('Enter a valid email');
      return;
    }
    try {
      await onSave({
        fullName: draft.fullName,
        position: draft.position,
        email,
        billEnabled: draft.billEnabled,
      });
      setDraft(EMPTY_DRAFT);
      setError('');
    } catch (err) {
      setError(err?.data?.message || err?.message || 'Could not add contact');
    }
  };

  return (
    <section className="cc-emails-editor cc-bill-contacts" aria-label="Bill contacts">
      <div className="cc-bill-contacts__intro">
        <p className="cc-emails-editor__hint">
          Add plantation bill contacts. Only contacts with <strong>Bill</strong> enabled are used
          when sending invoice emails (modal can uncheck for a single send).
        </p>
        <span className="cc-bill-contacts__count">
          {contacts?.length || 0} contact{(contacts?.length || 0) === 1 ? '' : 's'}
        </span>
      </div>

      <div className="cc-bill-contacts__table-wrap">
        <div className="cc-bill-contacts__cols" aria-hidden>
          <span>Name</span>
          <span>Position</span>
          <span>Email</span>
          <span>Bill</span>
          <span />
        </div>

        {contacts?.length ? (
          <ul className="cc-emails-editor__list cc-bill-contacts__list">
            {contacts.map((c) => (
              <li key={c.id} className="cc-bill-contacts__row">
                <input
                  className="cc-input"
                  defaultValue={c.fullName || ''}
                  placeholder="Name"
                  aria-label="Name"
                  onBlur={(ev) => {
                    const v = ev.target.value.trim();
                    if (v !== (c.fullName || '')) onSave({ id: c.id, fullName: v });
                  }}
                />
                <input
                  className="cc-input"
                  defaultValue={c.position || ''}
                  placeholder="Position"
                  aria-label="Position"
                  onBlur={(ev) => {
                    const v = ev.target.value.trim();
                    if (v !== (c.position || '')) onSave({ id: c.id, position: v });
                  }}
                />
                <input
                  className="cc-input"
                  type="email"
                  defaultValue={c.email || ''}
                  placeholder="Email"
                  aria-label="Email"
                  onBlur={(ev) => {
                    const v = String(ev.target.value || '')
                      .trim()
                      .toLowerCase();
                    if (v && v !== c.email) onSave({ id: c.id, email: v });
                  }}
                />
                <label className="cc-bill-toggle" title="Bill / email">
                  <input
                    type="checkbox"
                    checked={Boolean(c.billEnabled)}
                    onChange={(ev) => onToggleBill(c.id, ev.target.checked)}
                  />
                  <span>Bill</span>
                </label>
                <button
                  type="button"
                  className="cc-btn cc-btn--ghost cc-emails-editor__remove"
                  onClick={() => onDelete(c.id)}
                  disabled={saving}
                  aria-label={`Remove ${c.email}`}
                  title="Remove"
                >
                  <FaTrash aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="cc-bill-contacts__empty">
            <p className="cc-emails-editor__empty">No bill contacts yet. Add the first contact below.</p>
          </div>
        )}
      </div>

      <div className="cc-bill-contacts__add-card">
        <h4 className="cc-bill-contacts__add-title">Add contact</h4>
        <div className="cc-bill-contacts__add">
          <input
            className="cc-input"
            placeholder="Full name"
            value={draft.fullName}
            onChange={(ev) => setDraft((d) => ({ ...d, fullName: ev.target.value }))}
          />
          <input
            className="cc-input"
            placeholder="Position"
            value={draft.position}
            onChange={(ev) => setDraft((d) => ({ ...d, position: ev.target.value }))}
          />
          <input
            className="cc-input"
            type="email"
            placeholder="name@company.com"
            value={draft.email}
            onChange={(ev) => setDraft((d) => ({ ...d, email: ev.target.value }))}
            onKeyDown={(ev) => {
              if (ev.key === 'Enter') {
                ev.preventDefault();
                add(ev);
              }
            }}
          />
          <label className="cc-bill-toggle">
            <input
              type="checkbox"
              checked={draft.billEnabled}
              onChange={(ev) => setDraft((d) => ({ ...d, billEnabled: ev.target.checked }))}
            />
            <span>Bill</span>
          </label>
          <button type="button" className="cc-btn cc-btn--primary" onClick={add} disabled={saving}>
            <FaPlus aria-hidden /> Add
          </button>
        </div>
        {error ? <p className="cc-emails-editor__error">{error}</p> : null}
      </div>
    </section>
  );
}

export function PlantationBillContactsEditor({ plantationId, onChanged }) {
  const { data, isLoading, refetch } = useListPlantationBillContactsQuery(plantationId, {
    skip: !plantationId,
  });
  const [createContact, { isLoading: creating }] = useCreatePlantationBillContactMutation();
  const [updateContact, { isLoading: updating }] = useUpdatePlantationBillContactMutation();
  const [deleteContact, { isLoading: deleting }] = useDeletePlantationBillContactMutation();
  const saving = creating || updating || deleting;
  const contacts = Array.isArray(data) ? data : [];

  const persist = async (payload) => {
    if (payload.id) {
      await updateContact(payload).unwrap();
    } else {
      await createContact({ plantationId, ...payload }).unwrap();
    }
    onChanged?.();
    refetch();
  };

  return isLoading ? (
    <p className="cc-emails-editor__hint">Loading contacts…</p>
  ) : (
    <ContactRows
      contacts={contacts}
      saving={saving}
      onSave={async (payload) => {
        try {
          await persist(payload);
          if (!payload.id) toast.success('Contact added');
        } catch (err) {
          toast.error(err?.data?.message || err?.message || 'Save failed');
          throw err;
        }
      }}
      onToggleBill={async (id, billEnabled) => {
        try {
          await persist({ id, billEnabled });
        } catch (err) {
          toast.error(err?.data?.message || err?.message || 'Update failed');
        }
      }}
      onDelete={async (id) => {
        try {
          await deleteContact({ id, plantationId }).unwrap();
          toast.success('Contact removed');
          onChanged?.();
          refetch();
        } catch (err) {
          toast.error(err?.data?.message || err?.message || 'Delete failed');
        }
      }}
    />
  );
}

export function EstateBillContactsEditor({ estateId, onChanged }) {
  const { data, isLoading, refetch } = useListEstateBillContactsQuery(estateId, {
    skip: !estateId,
  });
  const [createContact, { isLoading: creating }] = useCreateEstateBillContactMutation();
  const [updateContact, { isLoading: updating }] = useUpdateEstateBillContactMutation();
  const [deleteContact, { isLoading: deleting }] = useDeleteEstateBillContactMutation();
  const saving = creating || updating || deleting;
  const contacts = Array.isArray(data) ? data : [];

  const persist = async (payload) => {
    if (payload.id) {
      await updateContact(payload).unwrap();
    } else {
      await createContact({ estateId, ...payload }).unwrap();
    }
    onChanged?.();
    refetch();
  };

  return isLoading ? (
    <p className="cc-emails-editor__hint">Loading contacts…</p>
  ) : (
    <ContactRows
      contacts={contacts}
      saving={saving}
      onSave={async (payload) => {
        try {
          await persist(payload);
          if (!payload.id) toast.success('Contact added');
        } catch (err) {
          toast.error(err?.data?.message || err?.message || 'Save failed');
          throw err;
        }
      }}
      onToggleBill={async (id, billEnabled) => {
        try {
          await persist({ id, billEnabled });
        } catch (err) {
          toast.error(err?.data?.message || err?.message || 'Update failed');
        }
      }}
      onDelete={async (id) => {
        try {
          await deleteContact({ id }).unwrap();
          toast.success('Contact removed');
          onChanged?.();
          refetch();
        } catch (err) {
          toast.error(err?.data?.message || err?.message || 'Delete failed');
        }
      }}
    />
  );
}

function EstateDetailPanel({ estateId }) {
  const { data, isLoading, isError, refetch } = useGetEstateBillDetailQuery(estateId, {
    skip: !estateId,
  });
  const [updateProfile, { isLoading: savingProfile }] = useUpdateEstateBillProfileMutation();
  const estate = data?.estate;
  const managers = Array.isArray(data?.managers) ? data.managers : [];
  const staff = Array.isArray(data?.staff) ? data.staff : [];
  const people = [
    ...managers.map((p) => ({ ...p, kind: 'manager' })),
    ...staff.map((p) => ({ ...p, kind: 'staff' })),
  ];

  const [editing, setEditing] = useState(false);
  const [profile, setProfile] = useState({
    address: '',
    telephone: '',
    email: '',
    minPlanSize: '',
    maxPlanSize: '',
  });

  useEffect(() => {
    if (!estate) return;
    setEditing(false);
    setProfile({
      address: estate.address || '',
      telephone: estate.telephone || '',
      email: estate.email || '',
      minPlanSize: estate.minPlanSize != null ? String(estate.minPlanSize) : '',
      maxPlanSize: estate.maxPlanSize != null ? String(estate.maxPlanSize) : '',
    });
  }, [estate]);

  const saveProfile = async () => {
    const email = String(profile.email || '')
      .trim()
      .toLowerCase();
    if (email && !EMAIL_RE.test(email)) {
      toast.error('Enter a valid estate email');
      return;
    }
    try {
      await updateProfile({
        estateId,
        plantationId: estate?.plantationId,
        address: profile.address,
        telephone: profile.telephone,
        email,
        minPlanSize: profile.minPlanSize,
        maxPlanSize: profile.maxPlanSize,
      }).unwrap();
      toast.success('Estate details saved');
      setEditing(false);
      refetch();
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Could not save estate details');
    }
  };

  if (isLoading) {
    return <p className="cc-emails-editor__hint">Loading estate details…</p>;
  }
  if (isError || !estate) {
    return <p className="cc-emails-editor__error">Could not load estate details.</p>;
  }

  return (
    <div className="cc-estate-detail">
      <section className="cc-estate-detail__card">
        <div className="cc-estate-detail__card-head">
          <div>
            <h3>{estate.estate}</h3>
            <span className="cc-estate-detail__id">ID {estate.id}</span>
          </div>
          <div className="cc-estate-detail__head-actions">
            {editing ? (
              <>
                <button
                  type="button"
                  className="cc-btn cc-btn--ghost"
                  disabled={savingProfile}
                  onClick={() => {
                    setEditing(false);
                    setProfile({
                      address: estate.address || '',
                      telephone: estate.telephone || '',
                      email: estate.email || '',
                      minPlanSize: estate.minPlanSize != null ? String(estate.minPlanSize) : '',
                      maxPlanSize: estate.maxPlanSize != null ? String(estate.maxPlanSize) : '',
                    });
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="cc-btn cc-btn--primary"
                  disabled={savingProfile}
                  onClick={() => void saveProfile()}
                >
                  <FaSave aria-hidden /> {savingProfile ? 'Saving…' : 'Save'}
                </button>
              </>
            ) : (
              <button type="button" className="cc-btn cc-btn--ghost" onClick={() => setEditing(true)}>
                Edit details
              </button>
            )}
          </div>
        </div>

        {editing ? (
          <div className="cc-estate-detail__grid cc-estate-detail__grid--edit">
            <label className="cc-estate-detail__item">
              <span className="cc-estate-detail__label">Address</span>
              <textarea
                className="cc-input"
                rows={2}
                value={profile.address}
                onChange={(e) => setProfile((p) => ({ ...p, address: e.target.value }))}
              />
            </label>
            <label className="cc-estate-detail__item">
              <span className="cc-estate-detail__label">Telephone</span>
              <input
                className="cc-input"
                value={profile.telephone}
                onChange={(e) => setProfile((p) => ({ ...p, telephone: e.target.value }))}
              />
            </label>
            <label className="cc-estate-detail__item">
              <span className="cc-estate-detail__label">Email</span>
              <input
                className="cc-input"
                type="email"
                value={profile.email}
                onChange={(e) => setProfile((p) => ({ ...p, email: e.target.value }))}
              />
            </label>
            <div className="cc-estate-detail__item cc-estate-detail__plan-sizes">
              <span className="cc-estate-detail__label">Plan size (Ha)</span>
              <div className="cc-estate-detail__plan-inputs">
                <input
                  className="cc-input"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Min"
                  value={profile.minPlanSize}
                  onChange={(e) => setProfile((p) => ({ ...p, minPlanSize: e.target.value }))}
                />
                <span aria-hidden>–</span>
                <input
                  className="cc-input"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Max"
                  value={profile.maxPlanSize}
                  onChange={(e) => setProfile((p) => ({ ...p, maxPlanSize: e.target.value }))}
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="cc-estate-detail__grid">
            <div className="cc-estate-detail__item">
              <span className="cc-estate-detail__label">Address</span>
              <span className="cc-estate-detail__value">{estate.address || '—'}</span>
            </div>
            <div className="cc-estate-detail__item">
              <span className="cc-estate-detail__label">Telephone</span>
              <span className="cc-estate-detail__value">{estate.telephone || '—'}</span>
            </div>
            <div className="cc-estate-detail__item">
              <span className="cc-estate-detail__label">Email</span>
              <span className="cc-estate-detail__value">{estate.email || '—'}</span>
            </div>
            <div className="cc-estate-detail__item">
              <span className="cc-estate-detail__label">Plan size</span>
              <span className="cc-estate-detail__value">
                {estate.minPlanSize != null || estate.maxPlanSize != null
                  ? `${estate.minPlanSize ?? '—'} – ${estate.maxPlanSize ?? '—'} Ha`
                  : '—'}
              </span>
            </div>
          </div>
        )}
      </section>

      <section className="cc-estate-detail__card">
        <div className="cc-estate-detail__card-head">
          <h3>People on this estate</h3>
          <span className="cc-bill-contacts__count">{people.length || 0}</span>
        </div>
        {!people.length ? (
          <p className="cc-emails-editor__empty">No active users linked to this estate.</p>
        ) : (
          <ul className="cc-estate-people">
            {people.map((p) => (
              <li
                key={`${p.kind}-${p.id}`}
                className={`cc-estate-people__card${
                  p.kind === 'manager' ? ' cc-estate-people__card--manager' : ''
                }`}
              >
                <div className="cc-estate-people__card-top">
                  <strong>{p.name || '—'}</strong>
                  <span
                    className={`cc-estate-people__badge${
                      p.kind === 'manager' ? ' cc-estate-people__badge--manager' : ''
                    }`}
                  >
                    {p.kind === 'manager' ? 'Manager' : 'Staff'}
                  </span>
                </div>
                <span className="cc-estate-people__meta">
                  {[p.jobRole, p.mobile, p.email].filter(Boolean).join(' · ') || '—'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="cc-estate-detail__card cc-estate-detail__card--contacts">
        <div className="cc-estate-detail__card-head">
          <h3>Bill contacts</h3>
        </div>
        <EstateBillContactsEditor estateId={estateId} onChanged={() => refetch()} />
      </section>
    </div>
  );
}

export function PlantationEstatesDrawer({ plantation, open, onClose }) {
  const plantationId = plantation?.id;
  const { data, isLoading } = useListEstatesForPlantationBillQuery(plantationId, {
    skip: !open || !plantationId,
  });
  const estates = Array.isArray(data) ? data : [];
  const [activeEstateId, setActiveEstateId] = useState(null);

  useEffect(() => {
    if (!open) setActiveEstateId(null);
  }, [open]);

  useEffect(() => {
    if (estates.length && activeEstateId == null) {
      setActiveEstateId(estates[0].id);
    }
  }, [estates, activeEstateId]);

  if (!open || !plantation) return null;

  return (
    <div className="cc-estates-drawer-overlay" role="presentation" onClick={onClose}>
      <aside
        className="cc-estates-drawer cc-estates-drawer--wide"
        role="dialog"
        aria-labelledby="cc-estates-drawer-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="cc-estates-drawer__header">
          <div>
            <h2 id="cc-estates-drawer-title">
              {plantation.plantation || plantation.name || `Plantation #${plantation.id}`}
            </h2>
            <p>Estates · contacts, people, address & phone</p>
          </div>
          <button type="button" className="cc-btn cc-btn--ghost" onClick={onClose}>
            Close
          </button>
        </header>
        <div className="cc-estates-drawer__body">
          <nav className="cc-estates-drawer__nav" aria-label="Estates">
            {isLoading ? <p>Loading estates…</p> : null}
            {!isLoading && !estates.length ? <p>No active estates.</p> : null}
            {estates.map((e) => (
              <button
                key={e.id}
                type="button"
                className={`cc-estates-drawer__estate${activeEstateId === e.id ? ' is-active' : ''}`}
                onClick={() => setActiveEstateId(e.id)}
              >
                <span className="cc-estates-drawer__estate-name">{e.estate}</span>
                <span className="cc-estates-drawer__estate-meta">
                  {[e.telephone, e.email].filter(Boolean).join(' · ') || `ID ${e.id}`}
                </span>
              </button>
            ))}
          </nav>
          <div className="cc-estates-drawer__editor">
            {activeEstateId ? (
              <EstateDetailPanel estateId={activeEstateId} />
            ) : (
              <p className="cc-emails-editor__empty">Select an estate.</p>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}

export default PlantationBillContactsEditor;
