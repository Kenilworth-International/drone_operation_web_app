import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FiAlertCircle, FiAlertTriangle, FiCheckCircle } from 'react-icons/fi';
import '../styles/confirmDialog.css';

function renderParagraphs(message) {
  if (typeof message !== 'string') return message;
  return message
    .split(/\n{2,}|\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, idx) => (
      // eslint-disable-next-line react/no-array-index-key
      <p key={idx}>{line}</p>
    ));
}

/**
 * In-app confirmation / notice modal (replaces browser window.confirm / window.alert).
 * Portaled to document.body so it sits cleanly above any drawer or modal.
 */
export default function ConfirmDialog({
  open,
  title = 'Please confirm',
  message = '',
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'primary', // 'primary' | 'warning' | 'danger'
  alertOnly = false,
  busy = false,
  onConfirm,
  onCancel,
}) {
  const titleId = useId();
  const cancelBtnRef = useRef(null);
  const confirmBtnRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const focusTarget = alertOnly ? confirmBtnRef.current : cancelBtnRef.current;
    const timer = window.setTimeout(() => {
      focusTarget?.focus?.({ preventScroll: true });
    }, 0);
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !busy) {
        e.stopPropagation();
        onCancel?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, alertOnly, busy, onCancel]);

  if (!open || typeof document === 'undefined') return null;

  const resolvedTone = tone === 'danger' || tone === 'warning' ? tone : 'primary';
  const Icon =
    resolvedTone === 'danger'
      ? FiAlertCircle
      : resolvedTone === 'warning'
        ? FiAlertTriangle
        : FiCheckCircle;

  return createPortal(
    <div
      className="dsms-confirm-overlay"
      role="presentation"
      onClick={() => {
        if (!busy) onCancel?.();
      }}
    >
      <div
        className="dsms-confirm-card"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="dsms-confirm-head">
          <div className="dsms-confirm-head-main">
            <span className={`dsms-confirm-badge dsms-confirm-badge--${resolvedTone}`} aria-hidden>
              <Icon />
            </span>
            <h3 id={titleId} className="dsms-confirm-title">
              {title}
            </h3>
          </div>
          <button
            type="button"
            className="dsms-confirm-close"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close"
          >
            ×
          </button>
        </header>
        <div className="dsms-confirm-body">{renderParagraphs(message)}</div>
        <footer className="dsms-confirm-actions">
          {!alertOnly ? (
            <button
              ref={cancelBtnRef}
              type="button"
              className="dsms-confirm-btn dsms-confirm-btn--cancel"
              onClick={onCancel}
              disabled={busy}
            >
              {cancelLabel}
            </button>
          ) : null}
          <button
            ref={confirmBtnRef}
            type="button"
            className={`dsms-confirm-btn dsms-confirm-btn--${resolvedTone}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Please wait…' : confirmLabel}
          </button>
        </footer>
      </div>
    </div>,
    document.body
  );
}

/**
 * Promise-based hook:
 *   const [askConfirm, confirmDialog] = useConfirmDialog();
 *   const ok = await askConfirm({ title, message, confirmLabel, tone });
 *   // render {confirmDialog} anywhere in JSX
 */
export function useConfirmDialog() {
  const [state, setState] = useState(null);
  const resolverRef = useRef(null);

  const askConfirm = useCallback((options = {}) => {
    const opts = typeof options === 'string' ? { message: options } : options;
    return new Promise((resolve) => {
      resolverRef.current = resolve;
      setState({
        title: opts.title || (opts.alertOnly ? 'Notice' : 'Please confirm'),
        message: opts.message || '',
        confirmLabel: opts.confirmLabel || (opts.alertOnly ? 'OK' : 'Confirm'),
        cancelLabel: opts.cancelLabel || 'Cancel',
        tone: opts.danger ? 'danger' : opts.tone || 'primary',
        alertOnly: Boolean(opts.alertOnly),
      });
    });
  }, []);

  const finish = useCallback((result) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setState(null);
    resolve?.(result);
  }, []);

  const confirmDialog = (
    <ConfirmDialog
      open={Boolean(state)}
      title={state?.title}
      message={state?.message}
      confirmLabel={state?.confirmLabel}
      cancelLabel={state?.cancelLabel}
      tone={state?.tone}
      alertOnly={state?.alertOnly}
      onConfirm={() => finish(true)}
      onCancel={() => finish(false)}
    />
  );

  return [askConfirm, confirmDialog];
}
