import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  useGetUserJobRolesQuery,
  useCreateUserJobRoleMutation,
  useUpdateUserJobRoleMutation,
  useGetUserLevelsQuery,
  useGetUserMemberTypesQuery,
} from '../../../api/services NodeJs/jdManagementApi';

function unwrapList(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
}

function getUserId() {
  try {
    return JSON.parse(localStorage.getItem('userData') || '{}')?.id || null;
  } catch {
    return null;
  }
}

const EMPTY = {
  designation: '',
  jdCode: '',
  userLevelId: '',
  userMemberTypeId: '',
  status: '1',
};

/**
 * ICT master: user_job_roles (designation + jdCode used across Users / Fleet / HR).
 */
export default function JobRolesMasterPanel({ onMessage }) {
  const { data: rolesPayload, refetch, isLoading } = useGetUserJobRolesQuery();
  const { data: levelsPayload } = useGetUserLevelsQuery();
  const { data: membersPayload } = useGetUserMemberTypesQuery();
  const [createRole] = useCreateUserJobRoleMutation();
  const [updateRole] = useUpdateUserJobRoleMutation();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const roles = useMemo(() => unwrapList(rolesPayload), [rolesPayload]);
  const levels = useMemo(() => unwrapList(levelsPayload), [levelsPayload]);
  const members = useMemo(() => unwrapList(membersPayload), [membersPayload]);

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return [...roles]
      .filter((r) => {
        if (statusFilter === 'active' && Number(r.status) !== 1) return false;
        if (statusFilter === 'inactive' && Number(r.status) === 1) return false;
        if (!term) return true;
        return [r.designation, r.jdCode, r.userLevelName, r.memberTypeName]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(term));
      })
      .sort((a, b) => {
        const sa = Number(a.status) === 1 ? 0 : 1;
        const sb = Number(b.status) === 1 ? 0 : 1;
        if (sa !== sb) return sa - sb;
        return String(a.designation || '').localeCompare(String(b.designation || ''), undefined, {
          sensitivity: 'base',
        });
      });
  }, [roles, search, statusFilter]);

  const openAdd = () => {
    setEditing(null);
    setDraft(EMPTY);
    setModalOpen(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    setDraft({
      designation: row.designation || '',
      jdCode: row.jdCode || '',
      userLevelId: row.userLevelId != null ? String(row.userLevelId) : '',
      userMemberTypeId: row.userMemberTypeId != null ? String(row.userMemberTypeId) : '',
      status: String(Number(row.status) === 0 ? 0 : 1),
    });
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditing(null);
    setDraft(EMPTY);
  };

  const save = async () => {
    const designation = String(draft.designation || '').trim();
    const jdCode = String(draft.jdCode || '').trim();
    if (!designation || !jdCode) {
      onMessage?.({ type: 'error', text: 'Designation and JD code are required.' });
      return;
    }
    setSaving(true);
    const userId = getUserId();
    try {
      const payload = {
        designation,
        jdCode,
        userLevelId: draft.userLevelId ? Number(draft.userLevelId) : null,
        userMemberTypeId: draft.userMemberTypeId ? Number(draft.userMemberTypeId) : null,
        status: Number(draft.status) === 0 ? 0 : 1,
      };
      if (editing?.id) {
        await updateRole({
          id: editing.id,
          ...payload,
          updatedBy: userId,
        }).unwrap();
        onMessage?.({ type: 'success', text: 'Job role updated.' });
      } else {
        await createRole({
          ...payload,
          createdBy: userId,
        }).unwrap();
        onMessage?.({ type: 'success', text: 'Job role added.' });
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

  const toggleStatus = async (row) => {
    const next = Number(row.status) === 1 ? 0 : 1;
    try {
      await updateRole({
        id: row.id,
        status: next,
        updatedBy: getUserId(),
      }).unwrap();
      onMessage?.({
        type: 'success',
        text: next === 1 ? 'Job role activated.' : 'Job role deactivated.',
      });
      await refetch();
    } catch (err) {
      onMessage?.({
        type: 'error',
        text: err?.data?.message || err?.error || err?.message || 'Status update failed',
      });
    }
  };

  return (
    <div className="vehicle-admin-card-master-data">
      <div className="master-data-chemicals-head-master-data">
        <div className="master-data-chemicals-head-text-master-data">
          <h3>Job Roles</h3>
          <p className="vehicle-master-note-master-data">
            Designations and JD codes from `user_job_roles` (e.g. tec = Technician, used in Users and Fleet approve).
          </p>
        </div>
        <button
          type="button"
          className="btn-submit-master-data master-data-chemicals-add-btn-master-data"
          onClick={openAdd}
        >
          Add job role
        </button>
      </div>

      <div className="master-edit-grid-2col-master-data" style={{ marginTop: 12, marginBottom: 8 }}>
        <div className="master-edit-field-master-data">
          <label htmlFor="job-role-search">Search</label>
          <input
            id="job-role-search"
            className="master-edit-input-master-data"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Designation, JD code, level…"
            autoComplete="off"
          />
        </div>
        <div className="master-edit-field-master-data">
          <label htmlFor="job-role-status-filter">Status</label>
          <select
            id="job-role-status-filter"
            className="master-edit-input-master-data"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="all">All</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
      </div>

      <div className="vehicle-table-wrap-master-data" style={{ marginTop: 8 }}>
        {isLoading ? (
          <p className="vehicle-master-note-master-data">Loading…</p>
        ) : (
          <table className="vehicle-table-master-data">
            <thead>
              <tr>
                <th>ID</th>
                <th>Designation</th>
                <th>JD code</th>
                <th>User level</th>
                <th>Member type</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7}>No job roles found.</td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.id}>
                    <td>{row.id}</td>
                    <td>{row.designation}</td>
                    <td>
                      <code>{row.jdCode}</code>
                    </td>
                    <td>{row.userLevelName || '—'}</td>
                    <td>{row.memberTypeName || '—'}</td>
                    <td>
                      <span
                        className={
                          Number(row.status) === 1
                            ? 'status-chip-master-data active-master-data ictmdx-status-chip ictmdx-status-chip--active'
                            : 'status-chip-master-data inactive-master-data ictmdx-status-chip ictmdx-status-chip--inactive'
                        }
                      >
                        {Number(row.status) === 1 ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="action-btn-master-data neutral-master-data"
                          onClick={() => openEdit(row)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="action-btn-master-data neutral-master-data"
                          onClick={() => toggleStatus(row)}
                        >
                          {Number(row.status) === 1 ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>

      {modalOpen
        ? createPortal(
            <div className="update-popup-overlay-master-data" role="presentation" onClick={closeModal}>
              <div
                className="update-popup-card-master-data"
                role="dialog"
                aria-modal="true"
                onClick={(e) => e.stopPropagation()}
              >
                <h3>{editing ? 'Edit job role' : 'Add job role'}</h3>
                <div className="master-edit-grid-2col-master-data">
                  <div className="master-edit-field-master-data master-edit-field-span2-master-data">
                    <label htmlFor="job-role-designation">Designation *</label>
                    <input
                      id="job-role-designation"
                      className="master-edit-input-master-data"
                      value={draft.designation}
                      onChange={(e) => setDraft((p) => ({ ...p, designation: e.target.value }))}
                      placeholder="e.g. Technician"
                      autoComplete="off"
                    />
                  </div>
                  <div className="master-edit-field-master-data">
                    <label htmlFor="job-role-jdcode">JD code *</label>
                    <input
                      id="job-role-jdcode"
                      className="master-edit-input-master-data"
                      value={draft.jdCode}
                      onChange={(e) => setDraft((p) => ({ ...p, jdCode: e.target.value }))}
                      placeholder="e.g. tec"
                      autoComplete="off"
                    />
                  </div>
                  <div className="master-edit-field-master-data">
                    <label htmlFor="job-role-status">Status</label>
                    <select
                      id="job-role-status"
                      className="master-edit-input-master-data"
                      value={draft.status}
                      onChange={(e) => setDraft((p) => ({ ...p, status: e.target.value }))}
                    >
                      <option value="1">Active</option>
                      <option value="0">Inactive</option>
                    </select>
                  </div>
                  <div className="master-edit-field-master-data">
                    <label htmlFor="job-role-level">User level</label>
                    <select
                      id="job-role-level"
                      className="master-edit-input-master-data"
                      value={draft.userLevelId}
                      onChange={(e) => setDraft((p) => ({ ...p, userLevelId: e.target.value }))}
                    >
                      <option value="">—</option>
                      {levels.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.userLevel || l.levelCode || `Level #${l.id}`}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="master-edit-field-master-data">
                    <label htmlFor="job-role-member">Member type</label>
                    <select
                      id="job-role-member"
                      className="master-edit-input-master-data"
                      value={draft.userMemberTypeId}
                      onChange={(e) => setDraft((p) => ({ ...p, userMemberTypeId: e.target.value }))}
                    >
                      <option value="">—</option>
                      {members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.memberType || m.typeCode || `Type #${m.id}`}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="update-popup-actions-master-data" style={{ marginTop: 16 }}>
                  <button type="button" className="action-btn-master-data neutral-master-data" onClick={closeModal}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn-submit-master-data"
                    onClick={save}
                    disabled={saving}
                  >
                    {saving ? 'Saving…' : editing ? 'Save changes' : 'Add job role'}
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
