import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { FaEye, FaEyeSlash, FaPlus, FaPlug, FaSave, FaTimes } from 'react-icons/fa';
import { toast } from 'react-toastify';
import {
  useListSystemMailProfilesQuery,
  useCreateSystemMailProfileMutation,
  useUpdateSystemMailProfileMutation,
  useDeactivateSystemMailProfileMutation,
  useTestSystemMailProfileMutation,
  useListSystemMailTemplatesQuery,
  useUpdateSystemMailTemplateMutation,
} from '../../../api/services NodeJs/systemMailApi';
import '../../../styles/ictDevelopment.css';
import '../../../styles/authControls.css';
import '../appVersions/appVersionManagement.css';
import './mailSettings.css';

const EMPTY_PROFILE = {
  code: '',
  name: '',
  fromEmail: '',
  fromName: 'Kenilworth',
  smtpHost: 'mail.kenilworthinternational.com',
  smtpPort: 465,
  smtpSecure: true,
  smtpUser: '',
  smtpPassword: '',
  isDefault: false,
};

function ProfilesPanel() {
  const { data, isLoading, refetch } = useListSystemMailProfilesQuery();
  const [createProfile, { isLoading: creating }] = useCreateSystemMailProfileMutation();
  const [updateProfile, { isLoading: updating }] = useUpdateSystemMailProfileMutation();
  const [deactivateProfile] = useDeactivateSystemMailProfileMutation();
  const [testProfile, { isLoading: testing }] = useTestSystemMailProfileMutation();
  const profiles = Array.isArray(data) ? data : [];

  const [showModal, setShowModal] = useState(false);
  const [editId, setEditId] = useState(null);
  const [form, setForm] = useState(EMPTY_PROFILE);
  const [testResult, setTestResult] = useState(null);
  const [testFingerprint, setTestFingerprint] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const formFingerprint = useMemo(
    () =>
      JSON.stringify({
        id: editId || null,
        host: form.smtpHost,
        port: form.smtpPort,
        secure: form.smtpSecure,
        user: form.smtpUser || form.fromEmail,
        // password presence only — avoid storing secret in fingerprint string beyond length
        pwdLen: String(form.smtpPassword || '').length,
        from: form.fromEmail,
      }),
    [editId, form]
  );

  const testPassedForForm =
    Boolean(testResult?.ok) && testFingerprint === formFingerprint && testFingerprint !== '';

  const openCreate = () => {
    setEditId(null);
    setForm({ ...EMPTY_PROFILE });
    setTestResult(null);
    setTestFingerprint('');
    setShowPassword(false);
    setShowModal(true);
  };

  const openEdit = (p) => {
    setEditId(p.id);
    setForm({
      code: p.code,
      name: p.name,
      fromEmail: p.fromEmail,
      fromName: p.fromName,
      smtpHost: p.smtpHost,
      smtpPort: p.smtpPort,
      smtpSecure: p.smtpSecure,
      smtpUser: p.smtpUser || '',
      smtpPassword: '',
      isDefault: p.isDefault,
    });
    setTestResult(null);
    setTestFingerprint('');
    setShowPassword(false);
    setShowModal(true);
  };

  const closeModal = () => {
    if (creating || updating || testing) return;
    setShowModal(false);
    setEditId(null);
    setForm({ ...EMPTY_PROFILE });
    setTestResult(null);
    setTestFingerprint('');
    setShowPassword(false);
  };

  const buildTestPayload = () => ({
    id: editId || undefined,
    ...form,
    smtpUser: form.smtpUser || form.fromEmail,
  });

  const onTestLogin = async () => {
    setTestResult({ ok: null, message: 'Connecting to SMTP…', hint: '' });
    try {
      const result = await testProfile(buildTestPayload()).unwrap();
      const next = {
        ok: true,
        message: result?.message || result?.title || 'SMTP login OK',
        hint: result?.hint || 'Credentials accepted. You can save this profile.',
        smtpUser: result?.smtpUser,
        smtpHost: result?.smtpHost,
        smtpPort: result?.smtpPort,
        errorCode: null,
      };
      setTestResult(next);
      setTestFingerprint(formFingerprint);
      toast.success(next.message);
      return true;
    } catch (err) {
      const payload = err?.data || {};
      const details = payload.data && typeof payload.data === 'object' ? payload.data : {};
      const message =
        details.message || details.title || payload.message || err?.message || 'SMTP login failed';
      const hint = details.hint || payload.hint || '';
      const next = {
        ok: false,
        message,
        hint,
        errorCode: details.errorCode || payload.code || null,
        usedStoredPassword: Boolean(details.usedStoredPassword),
        smtpUser: details.smtpUser || null,
        smtpHost: details.smtpHost || null,
        smtpPort: details.smtpPort || null,
      };
      setTestResult(next);
      setTestFingerprint('');
      toast.error(message);
      return false;
    }
  };

  const onSave = async (e) => {
    e.preventDefault();
    if (!testPassedForForm) {
      const ok = await onTestLogin();
      if (!ok) return;
      // Result is shown in the panel; require an explicit second Save after success.
      toast.info('Login OK — review the result, then click Save profile again');
      return;
    }
    try {
      if (editId) {
        await updateProfile({ id: editId, ...form }).unwrap();
        toast.success('Profile saved');
      } else {
        await createProfile(form).unwrap();
        toast.success('Profile created');
      }
      closeModal();
      refetch();
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Save failed');
    }
  };

  return (
    <>
      <div className="mail-settings-toolbar ict-dev-card">
        <div>
          <h3 className="ict-dev-section-title">SMTP profiles</h3>
          <p className="mail-settings-toolbar-hint">
            Payroll uses payroll@… · invoices use finance_reports@… (set under Email structures).
          </p>
        </div>
        <button type="button" className="avm-btn avm-btn-primary" onClick={openCreate}>
          <FaPlus aria-hidden /> Add profile
        </button>
      </div>

      {isLoading ? (
        <div className="avm-loading ict-dev-loading-state">Loading profiles…</div>
      ) : profiles.length === 0 ? (
        <div className="avm-empty ict-dev-empty-state ict-dev-card">
          <p>No mail profiles yet.</p>
          <button type="button" className="avm-btn avm-btn-primary" onClick={openCreate}>
            <FaPlus aria-hidden /> Add profile
          </button>
        </div>
      ) : (
        <div className="avm-table-wrap ict-dev-card ict-dev-section">
          <div className="avm-table-scroll">
            <table className="avm-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Code</th>
                  <th>From</th>
                  <th>SMTP</th>
                  <th>Status</th>
                  <th className="avm-col-actions">Actions</th>
                </tr>
              </thead>
              <tbody>
                {profiles.map((p) => (
                  <tr key={p.id}>
                    <td className="avm-cell-name">{p.name}</td>
                    <td className="avm-cell-id">{p.code}</td>
                    <td>
                      <div className="mail-settings-cell-stack">
                        <span>{p.fromEmail}</span>
                        <span className="mail-settings-muted">{p.fromName}</span>
                      </div>
                    </td>
                    <td className="avm-cell-id">
                      {p.smtpHost}:{p.smtpPort}
                      {p.smtpSecure ? ' · TLS' : ''}
                    </td>
                    <td>
                      <span className={`avm-badge ${p.isDefault ? 'badge-active' : 'badge-soft'}`}>
                        {p.isDefault ? 'Default' : 'Override'}
                      </span>{' '}
                      <span className={`avm-badge ${p.hasPassword ? 'badge-active' : 'badge-force'}`}>
                        {p.hasPassword ? 'Password set' : 'No password'}
                      </span>
                    </td>
                    <td className="avm-col-actions">
                      <div className="avm-actions">
                        <button type="button" className="avm-btn avm-btn-edit" onClick={() => openEdit(p)}>
                          Edit
                        </button>
                        {!p.isDefault ? (
                          <button
                            type="button"
                            className="avm-btn avm-btn-cancel"
                            onClick={async () => {
                              try {
                                await deactivateProfile({ id: p.id }).unwrap();
                                toast.success('Profile deactivated');
                                refetch();
                              } catch (err) {
                                toast.error(err?.data?.message || err?.message || 'Failed');
                              }
                            }}
                          >
                            Deactivate
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showModal
        ? createPortal(
            <div
              className="avm-modal-overlay mail-settings-modal-overlay"
              onClick={closeModal}
              role="presentation"
            >
              <div
                className="avm-modal mail-settings-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="mail-profile-modal-title"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="avm-modal-header">
                  <h2 id="mail-profile-modal-title">
                    {editId ? 'Edit mail profile' : 'Add mail profile'}
                  </h2>
                  <button
                    type="button"
                    className="avm-modal-close"
                    onClick={closeModal}
                    aria-label="Close"
                  >
                    <FaTimes />
                  </button>
                </div>
                <form onSubmit={onSave} className="avm-form mail-settings-modal-form">
                  <div className="mail-settings-modal-body">
                    <div className="avm-form-grid">
                      {!editId ? (
                        <div className="avm-field">
                          <label>Code *</label>
                          <input
                            value={form.code}
                            onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
                            placeholder="finance_reports"
                            required
                          />
                        </div>
                      ) : (
                        <div className="avm-field">
                          <label>Code</label>
                          <input value={form.code} disabled />
                        </div>
                      )}
                      <div className="avm-field">
                        <label>Name *</label>
                        <input
                          value={form.name}
                          onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                          required
                        />
                      </div>
                      <div className="avm-field">
                        <label>From email *</label>
                        <input
                          type="email"
                          value={form.fromEmail}
                          onChange={(e) => setForm((f) => ({ ...f, fromEmail: e.target.value }))}
                          required
                        />
                      </div>
                      <div className="avm-field">
                        <label>From name</label>
                        <input
                          value={form.fromName}
                          onChange={(e) => setForm((f) => ({ ...f, fromName: e.target.value }))}
                        />
                      </div>
                      <div className="avm-field">
                        <label>SMTP host *</label>
                        <input
                          value={form.smtpHost}
                          onChange={(e) => setForm((f) => ({ ...f, smtpHost: e.target.value }))}
                          required
                        />
                      </div>
                      <div className="avm-field">
                        <label>Port</label>
                        <input
                          type="number"
                          value={form.smtpPort}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, smtpPort: Number(e.target.value) || 465 }))
                          }
                        />
                      </div>
                      <div className="avm-field">
                        <label>SMTP user</label>
                        <input
                          value={form.smtpUser}
                          onChange={(e) => setForm((f) => ({ ...f, smtpUser: e.target.value }))}
                          placeholder="Defaults to from email"
                        />
                      </div>
                      <div className="avm-field">
                        <label>SMTP password {editId ? '(blank = keep stored)' : '*'}</label>
                        <div className="mail-settings-password-field">
                          <input
                            type={showPassword ? 'text' : 'password'}
                            value={form.smtpPassword}
                            onChange={(e) => setForm((f) => ({ ...f, smtpPassword: e.target.value }))}
                            autoComplete="new-password"
                            required={!editId}
                          />
                          <button
                            type="button"
                            className="mail-settings-password-toggle"
                            onClick={() => setShowPassword((v) => !v)}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            title={showPassword ? 'Hide password' : 'Show password'}
                          >
                            {showPassword ? <FaEyeSlash aria-hidden /> : <FaEye aria-hidden />}
                          </button>
                        </div>
                      </div>
                    </div>

                    <label className="mail-settings-check-row">
                      <input
                        type="checkbox"
                        checked={form.smtpSecure}
                        onChange={(e) => setForm((f) => ({ ...f, smtpSecure: e.target.checked }))}
                      />
                      Secure (TLS) — port 465 uses TLS automatically; 587 uses STARTTLS
                    </label>
                    <label className="mail-settings-check-row">
                      <input
                        type="checkbox"
                        checked={form.isDefault}
                        onChange={(e) => setForm((f) => ({ ...f, isDefault: e.target.checked }))}
                      />
                      Fallback default (only if a template has no profile override)
                    </label>

                    <div
                      className={`mail-settings-test-result${
                        testResult?.ok === true
                          ? ' is-ok'
                          : testResult?.ok === false
                            ? ' is-fail'
                            : testResult
                              ? ' is-pending'
                              : ''
                      }`}
                      role="status"
                      aria-live="polite"
                    >
                      {testResult ? (
                        <>
                          <strong>
                            {testResult.ok === true
                              ? 'Login successful'
                              : testResult.ok === false
                                ? 'Login failed'
                                : 'Testing login…'}
                            {testResult.errorCode ? (
                              <span className="mail-settings-test-code"> {testResult.errorCode}</span>
                            ) : null}
                          </strong>
                          <p>{testResult.message}</p>
                          {testResult.hint ? <p className="mail-settings-test-hint">{testResult.hint}</p> : null}
                          {testResult.ok === false && testResult.usedStoredPassword ? (
                            <p className="mail-settings-test-hint">
                              Tip: type the SMTP password again (do not leave blank) and re-test.
                            </p>
                          ) : null}
                          {testResult.ok === true ? (
                            <p className="mail-settings-modal-hint">
                              Review this result, then click Save profile to store settings.
                            </p>
                          ) : null}
                        </>
                      ) : (
                        <>
                          <strong>SMTP login not tested yet</strong>
                          <p>
                            Click <em>Test login</em> first. The result appears here before you save.
                            {editId
                              ? ' Leave password blank to test with the stored password.'
                              : ''}
                          </p>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="avm-modal-actions mail-settings-modal-actions">
                    <button
                      type="button"
                      className="avm-btn avm-btn-cancel"
                      onClick={closeModal}
                      disabled={creating || updating || testing}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="avm-btn mail-settings-btn-test"
                      disabled={testing || creating || updating}
                      onClick={() => void onTestLogin()}
                    >
                      <FaPlug aria-hidden /> {testing ? 'Testing…' : 'Test login'}
                    </button>
                    <button
                      type="submit"
                      className="avm-btn avm-btn-primary"
                      disabled={creating || updating || testing}
                      title={
                        testPassedForForm
                          ? 'Save verified profile'
                          : 'Runs Test login first, then save on the next click'
                      }
                    >
                      <FaSave aria-hidden />{' '}
                      {creating || updating
                        ? 'Saving…'
                        : testPassedForForm
                          ? editId
                            ? 'Save profile'
                            : 'Create profile'
                          : editId
                            ? 'Test & continue'
                            : 'Test & continue'}
                    </button>
                  </div>
                </form>
              </div>
            </div>,
            document.body
          )
        : null}
    </>
  );
}

function TemplatesPanel() {
  const { data: profiles } = useListSystemMailProfilesQuery();
  const { data, isLoading, refetch } = useListSystemMailTemplatesQuery();
  const [updateTemplate, { isLoading: saving }] = useUpdateSystemMailTemplateMutation();
  const templates = Array.isArray(data) ? data : [];
  const [selectedId, setSelectedId] = useState(null);

  const selected = useMemo(
    () => templates.find((t) => t.id === selectedId) || templates[0] || null,
    [templates, selectedId]
  );

  const [form, setForm] = useState(null);

  useEffect(() => {
    if (!selected) {
      setForm(null);
      return;
    }
    setForm({
      id: selected.id,
      name: selected.name,
      description: selected.description || '',
      subjectTemplate: selected.subjectTemplate,
      bodyHtmlTemplate: selected.bodyHtmlTemplate,
      profileId: selected.profileId || '',
      activated: selected.activated,
    });
    if (selectedId == null) setSelectedId(selected.id);
  }, [selected, selectedId]);

  const profileName = (id) => {
    const p = (Array.isArray(profiles) ? profiles : []).find((x) => Number(x.id) === Number(id));
    return p ? p.name : 'Company default';
  };

  const previewSubject = useMemo(() => {
    if (!form) return '';
    return String(form.subjectTemplate || '')
      .replace(/\{\{\s*plantation_name\s*\}\}/g, 'Demo Plantation')
      .replace(/\{\{\s*period_label\s*\}\}/g, '2026-11')
      .replace(/\{\{\s*invoice_no\s*\}\}/g, '26NOV_DEMO_0001')
      .replace(/\{\{\s*employee_name\s*\}\}/g, 'Jane Doe')
      .replace(/\{\{\s*greeting_name\s*\}\}/g, 'Jane')
      .replace(/\{\{\s*estate_name\s*\}\}/g, 'North Estate')
      .replace(/\{\{\s*footer_note\s*\}\}/g, 'System generated.');
  }, [form]);

  if (isLoading) {
    return <div className="avm-loading ict-dev-loading-state">Loading email structures…</div>;
  }

  if (!templates.length) {
    return (
      <div className="avm-empty ict-dev-empty-state ict-dev-card">
        <p>No email structures seeded. Run the invoice email SQL migration.</p>
      </div>
    );
  }

  return (
    <div className="mail-settings-split">
      <div className="avm-table-wrap ict-dev-card ict-dev-section mail-settings-list-panel">
        <h3 className="ict-dev-section-title">Email structures</h3>
        <div className="avm-table-scroll">
          <table className="avm-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Code</th>
                <th>Profile</th>
                <th>Status</th>
                <th className="avm-col-actions">Open</th>
              </tr>
            </thead>
            <tbody>
              {templates.map((t) => {
                const isOpen = selected?.id === t.id;
                return (
                  <tr
                    key={t.id}
                    className={isOpen ? 'mail-settings-row-active' : ''}
                    aria-selected={isOpen}
                    onClick={() => setSelectedId(t.id)}
                  >
                    <td className="avm-cell-name">
                      {t.name}
                      {isOpen ? <span className="mail-settings-editing-pill">Editing</span> : null}
                    </td>
                    <td className="avm-cell-id">{t.code}</td>
                    <td>{profileName(t.profileId)}</td>
                    <td>
                      <span className={`avm-badge ${t.activated ? 'badge-active' : 'badge-inactive'}`}>
                        {t.activated ? 'Active' : 'Off'}
                      </span>
                    </td>
                    <td className="avm-col-actions">
                      <button
                        type="button"
                        className="avm-btn avm-btn-edit"
                        aria-pressed={isOpen}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedId(t.id);
                        }}
                      >
                        {isOpen ? 'Open' : 'Edit'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {form ? (
        <form
          className="ict-dev-card ict-dev-section mail-settings-editor"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await updateTemplate({
                ...form,
                profileId: form.profileId === '' ? null : Number(form.profileId),
              }).unwrap();
              toast.success('Email structure saved');
              refetch();
            } catch (err) {
              toast.error(err?.data?.message || err?.message || 'Save failed');
            }
          }}
        >
          <div className="mail-settings-editor-heading">
            <h3 className="ict-dev-section-title">{form.name}</h3>
            <span className="mail-settings-editing-pill">Editing</span>
          </div>
          <p className="mail-settings-muted">Code: {selected?.code}</p>

          <div className="mail-settings-editor-scroll">
            <div className="avm-form-grid">
              <div className="avm-field">
                <label>Display name</label>
                <input
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  required
                />
              </div>
              <div className="avm-field">
                <label>Profile override</label>
                <select
                  value={form.profileId}
                  onChange={(e) => setForm((f) => ({ ...f, profileId: e.target.value }))}
                >
                  <option value="">Company default</option>
                  {(Array.isArray(profiles) ? profiles : []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.fromEmail})
                    </option>
                  ))}
                </select>
              </div>
              <div className="avm-field avm-field-full">
                <label>Description</label>
                <input
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                />
              </div>
              <div className="avm-field avm-field-full">
                <label>Subject template</label>
                <input
                  value={form.subjectTemplate}
                  onChange={(e) => setForm((f) => ({ ...f, subjectTemplate: e.target.value }))}
                  required
                />
              </div>
              <div className="avm-field avm-field-full">
                <label>Body HTML template</label>
                <textarea
                  rows={12}
                  value={form.bodyHtmlTemplate}
                  onChange={(e) => setForm((f) => ({ ...f, bodyHtmlTemplate: e.target.value }))}
                  required
                />
              </div>
            </div>

            <label className="mail-settings-check-row">
              <input
                type="checkbox"
                checked={form.activated}
                onChange={(e) => setForm((f) => ({ ...f, activated: e.target.checked }))}
              />
              Active
            </label>

            <div className="mail-settings-preview">
              <strong>Preview subject</strong>
              <p>{previewSubject}</p>
              <p className="mail-settings-muted">
                Placeholders: {'{{plantation_name}}'}, {'{{period_label}}'}, {'{{invoice_no}}'},{' '}
                {'{{greeting_name}}'}, {'{{estate_name}}'}, {'{{employee_name}}'}, {'{{footer_note}}'}
              </p>
            </div>
          </div>

          <div className="avm-modal-actions">
            <button type="submit" className="avm-btn avm-btn-primary" disabled={saving}>
              <FaSave aria-hidden /> {saving ? 'Saving…' : 'Save structure'}
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

export default function MailSettingsPage() {
  const [tab, setTab] = useState('profiles');
  const devBgUrl = `${process.env.PUBLIC_URL || ''}/assets/images/bg.jpg`;

  useEffect(() => {
    const root = document.querySelector('.content-dashboard');
    root?.classList.add('content-dashboard--mail-settings');
    return () => root?.classList.remove('content-dashboard--mail-settings');
  }, []);

  return (
    <div
      className="avm-container ict-dev-page ict-dev-stack mail-settings-page"
      style={{ '--ict-dev-bg-url': `url("${devBgUrl}")` }}
    >
      <div className="auth-controls-tabs mail-settings-tabs ict-dev-card" role="tablist">
        <button
          type="button"
          role="tab"
          className={`auth-controls-tab${tab === 'profiles' ? ' active' : ''}`}
          aria-selected={tab === 'profiles'}
          onClick={() => setTab('profiles')}
        >
          Profiles
        </button>
        <button
          type="button"
          role="tab"
          className={`auth-controls-tab${tab === 'templates' ? ' active' : ''}`}
          aria-selected={tab === 'templates'}
          onClick={() => setTab('templates')}
        >
          Email structures
        </button>
      </div>

      {tab === 'profiles' ? <ProfilesPanel /> : <TemplatesPanel />}
    </div>
  );
}
