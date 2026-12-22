import React, { useEffect, useMemo, useState } from 'react';
import { FaCopy, FaPlus, FaSave, FaTrash } from 'react-icons/fa';
import { Bars } from 'react-loader-spinner';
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
import { useSetEstateInitialBalanceMutation } from '../../../api/services NodeJs/mappingHierarchyApi';
import { useConfirmDialog } from '../../../components/ConfirmDialog';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/i;

function CcLoading({ label = 'Loading…', compact = false }) {
  return (
    <div className={`cc-loading${compact ? ' cc-loading--compact' : ''}`} role="status" aria-live="polite">
      <Bars
        height={compact ? 28 : 40}
        width={compact ? 28 : 40}
        color="#0f766e"
        ariaLabel="loading"
        visible
      />
      {label ? <p className="cc-loading__label">{label}</p> : null}
    </div>
  );
}

const EMPTY_DRAFT = { fullName: '', position: '', email: '', billEnabled: true, opsEnabled: false };

function normalizeEmail(value) {
  return String(value || '')
    .trim()
    .toLowerCase();
}

function ContactRows({
  contacts,
  saving,
  onSave,
  onDelete,
  onToggleBill,
  onToggleOps,
  hint,
  beforeAdd,
}) {
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [error, setError] = useState('');

  const add = async (e) => {
    e.preventDefault();
    const email = normalizeEmail(draft.email);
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
        opsEnabled: draft.opsEnabled,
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
          {hint || (
            <>
              Add plantation contacts. <strong>Bill</strong> is used for invoice emails;{' '}
              <strong>Ops</strong> marks estate ops-notice recipients (Day End, min 3h after complete).
              Only estate Ops contacts are emailed — plantation defaults are not used for ops mail.
            </>
          )}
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
          <span>Ops</span>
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
                <label className="cc-bill-toggle" title="Bill / invoice email">
                  <input
                    type="checkbox"
                    checked={Boolean(c.billEnabled)}
                    onChange={(ev) => onToggleBill(c.id, ev.target.checked)}
                  />
                  <span>Bill</span>
                </label>
                <label className="cc-bill-toggle" title="Ops completion notice email">
                  <input
                    type="checkbox"
                    checked={Boolean(c.opsEnabled)}
                    onChange={(ev) => onToggleOps?.(c.id, ev.target.checked)}
                  />
                  <span>Ops</span>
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

      {beforeAdd}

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
          <label className="cc-bill-toggle">
            <input
              type="checkbox"
              checked={draft.opsEnabled}
              onChange={(ev) => setDraft((d) => ({ ...d, opsEnabled: ev.target.checked }))}
            />
            <span>Ops</span>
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

/** Quick-add plantation bill contacts onto an estate (same plantation only). */
function PlantationContactsQuickAdd({
  plantationId,
  estateContacts,
  saving,
  onAdd,
}) {
  const { data, isLoading } = useListPlantationBillContactsQuery(plantationId, {
    skip: !plantationId,
  });
  const plantationContacts = Array.isArray(data) ? data : [];
  const [busyEmail, setBusyEmail] = useState('');
  const [addingAll, setAddingAll] = useState(false);

  const estateEmails = useMemo(() => {
    const set = new Set();
    for (const c of estateContacts || []) {
      const email = normalizeEmail(c.email);
      if (email) set.add(email);
    }
    return set;
  }, [estateContacts]);

  const available = useMemo(
    () =>
      plantationContacts.filter((c) => {
        const email = normalizeEmail(c.email);
        return email && EMAIL_RE.test(email) && !estateEmails.has(email);
      }),
    [plantationContacts, estateEmails]
  );

  const alreadyOnEstate = plantationContacts.length - available.length;

  const addOne = async (contact) => {
    const email = normalizeEmail(contact.email);
    if (!email) return;
    setBusyEmail(email);
    try {
      await onAdd({
        fullName: contact.fullName || '',
        position: contact.position || '',
        email,
        billEnabled: contact.billEnabled !== false,
        opsEnabled: Boolean(contact.opsEnabled),
      });
      toast.success(`Added ${email}`);
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Could not add contact');
    } finally {
      setBusyEmail('');
    }
  };

  const addAll = async () => {
    if (!available.length) return;
    setAddingAll(true);
    let ok = 0;
    let fail = 0;
    for (const contact of available) {
      try {
        await onAdd({
          fullName: contact.fullName || '',
          position: contact.position || '',
          email: normalizeEmail(contact.email),
          billEnabled: contact.billEnabled !== false,
          opsEnabled: Boolean(contact.opsEnabled),
        });
        ok += 1;
      } catch (_err) {
        fail += 1;
      }
    }
    setAddingAll(false);
    if (ok) toast.success(`Added ${ok} plantation contact${ok === 1 ? '' : 's'}`);
    if (fail) toast.error(`${fail} could not be added`);
  };

  if (!plantationId) return null;

  return (
    <div className="cc-bill-contacts__from-plant">
      <div className="cc-bill-contacts__from-plant-head">
        <div>
          <h4 className="cc-bill-contacts__add-title">From this plantation</h4>
          <p className="cc-emails-editor__hint">
            Quick-add bill contacts already on the plantation this estate belongs to. Duplicates are
            hidden.
          </p>
        </div>
        {available.length > 1 ? (
          <button
            type="button"
            className="cc-btn cc-btn--ghost"
            disabled={saving || addingAll || Boolean(busyEmail)}
            onClick={() => void addAll()}
          >
            <FaCopy aria-hidden /> {addingAll ? 'Adding…' : `Add all (${available.length})`}
          </button>
        ) : null}
      </div>

      {isLoading ? (
        <CcLoading compact label="Loading plantation contacts…" />
      ) : !plantationContacts.length ? (
        <p className="cc-emails-editor__empty">No plantation bill contacts yet.</p>
      ) : !available.length ? (
        <p className="cc-emails-editor__empty">
          All {alreadyOnEstate} plantation contact{alreadyOnEstate === 1 ? '' : 's'} already on this
          estate.
        </p>
      ) : (
        <ul className="cc-bill-contacts__from-plant-list">
          {available.map((c) => {
            const email = normalizeEmail(c.email);
            const busy = busyEmail === email || addingAll;
            return (
              <li key={c.id || email} className="cc-bill-contacts__from-plant-row">
                <div className="cc-bill-contacts__from-plant-meta">
                  <strong>{c.fullName || '—'}</strong>
                  <span>
                    {[c.position, email].filter(Boolean).join(' · ')}
                    {c.billEnabled === false ? ' · Bill off' : ''}
                    {c.opsEnabled ? ' · Ops' : ''}
                  </span>
                </div>
                <button
                  type="button"
                  className="cc-btn cc-btn--primary"
                  disabled={saving || busy}
                  onClick={() => void addOne(c)}
                >
                  <FaPlus aria-hidden /> {busy ? 'Adding…' : 'Add'}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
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
    <CcLoading label="Loading contacts…" />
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
      onToggleOps={async (id, opsEnabled) => {
        try {
          await persist({ id, opsEnabled });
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

export function EstateBillContactsEditor({ estateId, plantationId, onChanged }) {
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
    <CcLoading label="Loading bill contacts…" />
  ) : (
    <ContactRows
      contacts={contacts}
      saving={saving}
      hint={
        <>
          Estate contacts: enable <strong>Bill</strong> for invoice emails, and <strong>Ops</strong>{' '}
          for Day End completion notices (sent automatically at least 3 hours after Dir-Ops complete).
          Ops mail goes only to estate contacts with Ops checked — not plantation defaults.
        </>
      }
      beforeAdd={
        <PlantationContactsQuickAdd
          plantationId={plantationId}
          estateContacts={contacts}
          saving={saving}
          onAdd={async (payload) => {
            await persist(payload);
          }}
        />
      }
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
      onToggleOps={async (id, opsEnabled) => {
        try {
          await persist({ id, opsEnabled });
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
    return <CcLoading label="Loading estate details…" />;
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
        <EstateBillContactsEditor
          estateId={estateId}
          plantationId={estate.plantationId}
          onChanged={() => refetch()}
        />
      </section>
    </div>
  );
}

const ESTATE_BALANCE_AS_OF = '2026-11-01';

function formatBalanceAmount(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Estate-based invoicing: opening balance (A/C 1030) per estate, set once then locked. */
function EstateInitialBalanceCard({ estate, plantationId }) {
  const [setEstateBalance, { isLoading: saving }] = useSetEstateInitialBalanceMutation();
  const [askConfirm, confirmDialog] = useConfirmDialog();
  const isSet = estate?.initial_balance_1030 != null;
  const locked = isSet && Number(estate.initial_balance_1030_locked) === 1;
  const [value, setValue] = useState(isSet ? String(estate.initial_balance_1030) : '');

  useEffect(() => {
    setValue(isSet ? String(estate.initial_balance_1030) : '');
  }, [estate?.id, estate?.initial_balance_1030, isSet]);

  const save = async () => {
    const raw = String(value ?? '').trim();
    const n = Number(raw);
    if (raw === '' || !Number.isFinite(n)) {
      toast.error('Enter the initial balance amount');
      return;
    }
    const ok = await askConfirm({
      title: 'Save & lock estate balance',
      message: `Save initial balance LKR ${formatBalanceAmount(n)} for ${estate.estate}?\n\nOnce saved it is locked and cannot be changed (only ICT can re-enable editing).`,
      confirmLabel: 'Save & lock',
      tone: 'warning',
    });
    if (!ok) return;
    try {
      await setEstateBalance({ id: estate.id, plantation_id: plantationId, initial_balance_1030: n }).unwrap();
      toast.success('Estate initial balance saved and locked');
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Could not save initial balance');
    }
  };

  return (
    <section className="cc-estate-detail__card cc-estate-balance">
      <div className="cc-estate-detail__card-head">
        <div>
          <h3>Initial balance (A/C 1030)</h3>
          <span className="cc-estate-detail__id">
            Opening balance as of {ESTATE_BALANCE_AS_OF} · this plantation is invoiced per estate
          </span>
        </div>
        {isSet ? (
          <span className={`cc-estate-balance__state${locked ? ' is-locked' : ''}`}>
            {locked ? 'Locked' : 'Editing enabled by ICT'}
          </span>
        ) : null}
      </div>
      {locked ? (
        <p className="cc-estate-balance__value">LKR {formatBalanceAmount(estate.initial_balance_1030)}</p>
      ) : (
        <div className="cc-estate-balance__form">
          <input
            className="cc-input"
            type="number"
            step="0.01"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="0.00"
            aria-label={`Initial balance for ${estate.estate}`}
          />
          <button type="button" className="cc-btn cc-btn--primary" disabled={saving} onClick={() => void save()}>
            <FaSave aria-hidden /> {saving ? 'Saving…' : 'Save & lock'}
          </button>
        </div>
      )}
      {confirmDialog}
    </section>
  );
}

export function PlantationEstatesDrawer({ plantation, open, onClose }) {
  const plantationId = plantation?.id;
  const estateInvoicing =
    plantation?.plantation_invoicing != null && Number(plantation.plantation_invoicing) === 0;
  const { data, isLoading, isFetching } = useListEstatesForPlantationBillQuery(plantationId, {
    skip: !open || !plantationId,
  });
  const estates = Array.isArray(data) ? data : [];
  const [activeEstateId, setActiveEstateId] = useState(null);

  // Reset selection whenever the drawer closes or plantation changes,
  // otherwise the previous plantation's estate detail stays on screen.
  useEffect(() => {
    setActiveEstateId(null);
  }, [open, plantationId]);

  useEffect(() => {
    if (!open || !plantationId) return;
    if (!estates.length) {
      if (activeEstateId != null) setActiveEstateId(null);
      return;
    }
    const stillValid = estates.some((e) => Number(e.id) === Number(activeEstateId));
    if (!stillValid) {
      setActiveEstateId(estates[0].id);
    }
  }, [open, plantationId, estates, activeEstateId]);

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
            <p>
              Estates · contacts, people, address & phone
              {estateInvoicing ? ' · invoiced per estate (initial balance per estate)' : ''}
            </p>
          </div>
          <button type="button" className="cc-btn cc-btn--ghost" onClick={onClose}>
            Close
          </button>
        </header>
        <div className="cc-estates-drawer__body">
          <nav className="cc-estates-drawer__nav" aria-label="Estates">
            {isLoading || (isFetching && !estates.length) ? (
              <CcLoading compact label="Loading estates…" />
            ) : null}
            {!isLoading && !(isFetching && !estates.length) && !estates.length ? (
              <p>No active estates.</p>
            ) : null}
            {estates.map((e) => (
              <button
                key={`${plantationId}-${e.id}`}
                type="button"
                className={`cc-estates-drawer__estate${
                  Number(activeEstateId) === Number(e.id) ? ' is-active' : ''
                }`}
                onClick={() => setActiveEstateId(e.id)}
              >
                <span className="cc-estates-drawer__estate-name">{e.estate}</span>
                <span className="cc-estates-drawer__estate-meta">
                  {estateInvoicing
                    ? e.initial_balance_1030 != null
                      ? `Balance ${formatBalanceAmount(e.initial_balance_1030)}${
                          Number(e.initial_balance_1030_locked) === 1 ? ' 🔒' : ''
                        }`
                      : 'Initial balance not set'
                    : [e.telephone, e.email].filter(Boolean).join(' · ') || `ID ${e.id}`}
                </span>
              </button>
            ))}
          </nav>
          <div className="cc-estates-drawer__editor">
            {activeEstateId && estates.some((e) => Number(e.id) === Number(activeEstateId)) ? (
              <>
                {estateInvoicing ? (
                  <EstateInitialBalanceCard
                    estate={estates.find((e) => Number(e.id) === Number(activeEstateId))}
                    plantationId={plantationId}
                  />
                ) : null}
                <EstateDetailPanel key={`estate-${plantationId}-${activeEstateId}`} estateId={activeEstateId} />
              </>
            ) : isLoading || isFetching ? (
              <CcLoading label="Loading estate details…" />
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
