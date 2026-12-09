import React, { useEffect, useMemo, useState } from 'react';
import { FaSave } from 'react-icons/fa';
import { toast } from 'react-toastify';
import {
  useListSystemMailFunctionsQuery,
  useUpdateSystemMailFunctionMutation,
} from '../../../api/services NodeJs/systemMailApi';

const OPSROOM_KEY = 'opsroom_plan_completed';

function emptyOpsroomForm() {
  return {
    id: null,
    functionKey: OPSROOM_KEY,
    name: 'Opsroom plan completed emails',
    description: '',
    isEnabled: true,
    pollIntervalHours: 2,
    delayHours: 3,
    autoMinPickedDate: '2026-11-01',
    batchLimit: 25,
    showManualSend: true,
    showResendHistory: true,
  };
}

function formFromFunction(fn) {
  if (!fn) return emptyOpsroomForm();
  const cfg = fn.config || {};
  return {
    id: fn.id,
    functionKey: fn.functionKey || OPSROOM_KEY,
    name: fn.name || 'Opsroom plan completed emails',
    description: fn.description || '',
    isEnabled: fn.isEnabled !== false,
    pollIntervalHours: Number(cfg.pollIntervalHours) || 2,
    delayHours: Number(cfg.delayHours) || 0,
    autoMinPickedDate: cfg.autoMinPickedDate || '2026-11-01',
    batchLimit: Number(cfg.batchLimit) || 25,
    showManualSend: cfg.showManualSend !== false,
    showResendHistory: cfg.showResendHistory !== false,
  };
}

function formatDisplayDate(ymd) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd || '—';
  const [y, m, d] = ymd.split('-');
  return `${d}/${m}/${y}`;
}

export default function EmailFunctionsPanel() {
  const { data, isLoading, refetch } = useListSystemMailFunctionsQuery();
  const [updateFunction, { isLoading: saving }] = useUpdateSystemMailFunctionMutation();
  const functions = Array.isArray(data) ? data : [];

  const opsroomFn = useMemo(
    () => functions.find((f) => f.functionKey === OPSROOM_KEY) || functions[0] || null,
    [functions]
  );

  const [form, setForm] = useState(emptyOpsroomForm);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setForm(formFromFunction(opsroomFn));
    setDirty(false);
  }, [opsroomFn]);

  const setField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  };

  const handleSave = async () => {
    try {
      await updateFunction({
        id: form.id,
        functionKey: form.functionKey,
        name: form.name,
        description: form.description,
        isEnabled: form.isEnabled,
        config: {
          pollIntervalHours: Number(form.pollIntervalHours) || 2,
          delayHours: Number(form.delayHours) || 0,
          autoMinPickedDate: form.autoMinPickedDate,
          batchLimit: Number(form.batchLimit) || 25,
          showManualSend: Boolean(form.showManualSend),
          showResendHistory: Boolean(form.showResendHistory),
        },
      }).unwrap();
      toast.success('Email function settings saved');
      setDirty(false);
      refetch();
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Failed to save settings');
    }
  };

  if (isLoading && !opsroomFn) {
    return (
      <div className="avm-loading ict-dev-card">
        <p>Loading email functions…</p>
      </div>
    );
  }

  return (
    <div className="mail-settings-functions ict-dev-card">
      <div className="mail-settings-toolbar">
        <div>
          <h2 className="ict-dev-section-title">Email functions</h2>
          <p className="mail-settings-toolbar-hint">
            Operational rules for automated system emails. Profiles and templates stay on the other
            tabs — this controls when jobs run and which Opsroom actions are visible.
          </p>
        </div>
        <button
          type="button"
          className="avm-btn avm-btn-primary"
          onClick={handleSave}
          disabled={saving || !dirty}
        >
          <FaSave aria-hidden /> {saving ? 'Saving…' : 'Save'}
        </button>
      </div>

      <div className="mail-fn-layout">
        <section className="mail-fn-panel">
          <header className="mail-fn-panel__head">
            <div>
              <p className="mail-fn-kicker">Opsroom</p>
              <h3 className="mail-fn-panel__title">{form.name}</h3>
              <p className="mail-fn-panel__desc">
                {form.description ||
                  'Day End Dir-Ops completion notice to estate Ops contacts.'}
              </p>
              <span className="mail-fn-key">{form.functionKey}</span>
            </div>
            <label className="mail-fn-switch">
              <input
                type="checkbox"
                checked={Boolean(form.isEnabled)}
                onChange={(e) => setField('isEnabled', e.target.checked)}
              />
              <span className="mail-fn-switch__ui" aria-hidden />
              <span className="mail-fn-switch__label">
                {form.isEnabled ? 'Auto send on' : 'Auto send off'}
              </span>
            </label>
          </header>

          <h4 className="mail-fn-section-title">Schedule</h4>
          <div className="mail-fn-grid">
            <label className="mail-fn-field">
              <span>Check every (hours)</span>
              <input
                type="number"
                min={1}
                max={24}
                step={1}
                value={form.pollIntervalHours}
                onChange={(e) => setField('pollIntervalHours', e.target.value)}
              />
              <small>How often the server looks for due Day End plans.</small>
            </label>

            <label className="mail-fn-field">
              <span>Send after completed (hours)</span>
              <input
                type="number"
                min={0}
                max={168}
                step={1}
                value={form.delayHours}
                onChange={(e) => setField('delayHours', e.target.value)}
              />
              <small>Minimum wait after Dir-Ops Completed before auto send.</small>
            </label>

            <label className="mail-fn-field">
              <span>Auto from plan date</span>
              <input
                type="date"
                value={form.autoMinPickedDate}
                onChange={(e) => setField('autoMinPickedDate', e.target.value)}
              />
              <small>Auto job only for plans with picked date on/after this day.</small>
            </label>

            <label className="mail-fn-field">
              <span>Plans per check</span>
              <input
                type="number"
                min={1}
                max={100}
                step={1}
                value={form.batchLimit}
                onChange={(e) => setField('batchLimit', e.target.value)}
              />
              <small>Max plans processed in one auto cycle.</small>
            </label>
          </div>
        </section>

        <aside className="mail-fn-panel mail-fn-panel--side">
          <h4 className="mail-fn-section-title">Opsroom visibility</h4>
          <div className="mail-fn-toggles mail-fn-toggles--stack">
            <label className="mail-fn-check">
              <input
                type="checkbox"
                checked={Boolean(form.showManualSend)}
                onChange={(e) => setField('showManualSend', e.target.checked)}
              />
              <span>
                <strong>Show manual send</strong>
                <small>Paper-plane / send now on Day End Process</small>
              </span>
            </label>
            <label className="mail-fn-check">
              <input
                type="checkbox"
                checked={Boolean(form.showResendHistory)}
                onChange={(e) => setField('showResendHistory', e.target.checked)}
              />
              <span>
                <strong>Show resend in mail history</strong>
                <small>Retry / Resend actions on Ops mail history</small>
              </span>
            </label>
          </div>

          <h4 className="mail-fn-section-title">Active rule summary</h4>
          <ul className="mail-fn-summary">
            <li>
              <span>Auto job</span>
              <strong className={form.isEnabled ? 'is-on' : 'is-off'}>
                {form.isEnabled ? 'Enabled' : 'Disabled'}
              </strong>
            </li>
            <li>
              <span>Poll interval</span>
              <strong>Every {form.pollIntervalHours || 0}h</strong>
            </li>
            <li>
              <span>Completion delay</span>
              <strong>{form.delayHours || 0}h after Completed</strong>
            </li>
            <li>
              <span>Min plan date</span>
              <strong>{formatDisplayDate(form.autoMinPickedDate)}</strong>
            </li>
            <li>
              <span>Batch size</span>
              <strong>{form.batchLimit || 0} plans</strong>
            </li>
            <li>
              <span>Manual send</span>
              <strong className={form.showManualSend ? 'is-on' : 'is-off'}>
                {form.showManualSend ? 'Visible' : 'Hidden'}
              </strong>
            </li>
            <li>
              <span>History resend</span>
              <strong className={form.showResendHistory ? 'is-on' : 'is-off'}>
                {form.showResendHistory ? 'Visible' : 'Hidden'}
              </strong>
            </li>
          </ul>

          <p className="mail-fn-note">
            Auto mail uses the <em>operations_room</em> profile and{' '}
            <em>plan_ops_completed_notice</em> template. Manual send still requires Day End
            Completed and estate Ops contacts.
          </p>
        </aside>
      </div>
    </div>
  );
}
