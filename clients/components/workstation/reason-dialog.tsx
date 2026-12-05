'use client';
import type { WorkspaceErrorValue } from '../../lib/api';
import { WorkspaceError } from './workspace-error';
import { useWorkspaceLocale } from './workspace-locale';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MAX_REASON_LENGTH, validateReasonInput } from '../../lib/reason-dialog';
import { Button } from '../ui/button';
import { AlertTriangleIcon, XIcon } from './icons';

export type ReasonDialogTone = 'primary' | 'warning' | 'danger';

export interface ReasonDialogProps {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: ReasonDialogTone;
  requireReason?: boolean;
  maxReasonLength?: number;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  busy?: boolean;
  error?: WorkspaceErrorValue | null;
  onConfirm: (reason: string) => void | Promise<void>;
  onCancel: () => void;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    el => !el.hasAttribute('hidden') && el.tabIndex >= 0,
  );
}

/**
 * Controlled confirmation and audit-reason dialog (UI-02, UI-AT-04).
 * Portals to `document.body`, sets background DOM `inert`, traps `Tab`/`Shift+Tab`,
 * isolates `Escape`, and restores focus to the trigger control on close.
 */
export function ReasonDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  tone = 'primary',
  requireReason = false,
  maxReasonLength = MAX_REASON_LENGTH,
  reasonLabel = 'Reason',
  reasonPlaceholder = 'Enter producer reason...',
  busy = false,
  error = null,
  onConfirm,
  onCancel,
}: ReasonDialogProps) {
  const { copy } = useWorkspaceLocale();
  const titleId = useId();
  const descId = useId();
  const inputId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const confirmBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const [reason, setReason] = useState('');
  const [hasEdited, setHasEdited] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;

    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setReason('');
    setHasEdited(false);
    setSubmitError(null);

    const backgroundNodes: Array<{ el: HTMLElement; prevInert: boolean }> = [];
    for (const child of Array.from(document.body.children)) {
      if (!(child instanceof HTMLElement)) continue;
      if (child === dialogRef.current || child.tagName === 'SCRIPT' || child.tagName === 'STYLE') continue;
      backgroundNodes.push({ el: child, prevInert: child.inert });
      child.inert = true;
    }

    const frame = requestAnimationFrame(() => {
      if (requireReason) {
        textareaRef.current?.focus();
      } else {
        confirmBtnRef.current?.focus();
      }
    });

    return () => {
      cancelAnimationFrame(frame);
      for (const { el, prevInert } of backgroundNodes) {
        el.inert = prevInert;
      }
      const prev = previousFocusRef.current;
      previousFocusRef.current = null;
      if (prev && prev.isConnected && !prev.hasAttribute('disabled')) {
        prev.focus();
      }
    };
  }, [open, requireReason]);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (!busy) {
          onCancel();
        }
        return;
      }

      if (event.key !== 'Tab') return;
      const container = dialogRef.current;
      if (!container) return;
      const focusables = getFocusableElements(container);
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (!(active instanceof HTMLElement) || !container.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
        return;
      }
      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, busy, onCancel]);

  if (!open || typeof document === 'undefined') return null;

  const validation = validateReasonInput(requireReason, reason, maxReasonLength);
  const liveError = (hasEdited || validation.trimmed.length > maxReasonLength) && !validation.valid
    ? validation.error
    : null;
  const displayError = error || submitError || liveError;
  const overLimit = validation.trimmed.length > maxReasonLength;

  const borderTone =
    tone === 'danger'
      ? 'border-rose-800/80'
      : tone === 'warning'
        ? 'border-amber-700/80'
        : 'border-studio-800';

  const confirmClass =
    tone === 'danger'
      ? 'bg-rose-900 hover:bg-rose-800 text-rose-100 border border-rose-700'
      : undefined;

  async function submitConfirmed(trimmedReason: string) {
    await onConfirm(trimmedReason);
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    const check = validateReasonInput(requireReason, reason, maxReasonLength);
    if (!check.valid) {
      setSubmitError(check.error);
      return;
    }
    setSubmitError(null);
    void submitConfirmed(check.trimmed);
  }

  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onClick={event => {
        if (event.target === event.currentTarget && !busy) {
          onCancel();
        }
      }}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-2 backdrop-blur-sm sm:p-4"
    >
      <form
        onSubmit={handleSubmit}
        className={`glass-panel max-h-[calc(100dvh-1rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-lg border ${borderTone} p-4 text-studio-100 shadow-2xl space-y-4 sm:p-6`}
      >
        <header className="flex items-start justify-between gap-3 border-b border-studio-800 pb-3">
          <div className="flex items-start gap-2.5 min-w-0">
            {tone !== 'primary' && (
              <AlertTriangleIcon
                className={`size-5 mt-0.5 shrink-0 ${tone === 'danger' ? 'text-rose-400' : 'text-amber-400'}`}
              />
            )}
            <h2 id={titleId} className="text-lg font-semibold tracking-tight text-studio-100">
              {copy(title)}
            </h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label={copy("Close dialog")}
            className="flex size-11 shrink-0 items-center justify-center rounded text-studio-300 hover:bg-studio-800 focus-visible:outline-2 focus-visible:outline-lavender disabled:pointer-events-none disabled:opacity-50"
          >
            <XIcon className="size-4" />
          </button>
        </header>

        {description && (
          <p id={descId} className="text-sm leading-relaxed text-studio-300">
            {copy(description)}
          </p>
        )}

        {requireReason && (
          <div className="space-y-1.5">
            <label htmlFor={inputId} className="block text-xs font-semibold text-studio-200">
              {copy(reasonLabel)}
            </label>
            <textarea
              ref={textareaRef}
              id={inputId}
              rows={3}
              disabled={busy}
              value={reason}
              aria-invalid={Boolean(displayError)}
              onChange={event => {
                setReason(event.target.value);
                setHasEdited(true);
                if (submitError) setSubmitError(null);
              }}
              placeholder={copy(reasonPlaceholder)}
              className="w-full rounded border border-studio-700 bg-studio-900 p-2.5 text-base text-studio-100 placeholder:text-studio-400 sm:text-sm"
            />
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <p className="text-studio-500">
                {copy("Recorded in the immutable audit trail (non-empty reason required).")}</p>
              <span className={`font-mono shrink-0 ${overLimit ? 'text-rose-400' : 'text-studio-500'}`}>
                {validation.trimmed.length}/{maxReasonLength}
              </span>
            </div>
          </div>
        )}

        {displayError && (
          <p role="alert" className="rounded border border-rose-800 bg-rose-950/60 px-3 py-2 text-xs text-rose-300">
            <WorkspaceError value={displayError} />
          </p>
        )}

        <footer className="flex flex-wrap justify-end gap-2 border-t border-studio-800 pt-3">
          <Button type="button" variant="outline" disabled={busy} onClick={onCancel} className="h-11">
            {copy(cancelLabel)}
          </Button>
          <Button
            ref={confirmBtnRef}
            type="submit"
            variant={tone === 'danger' ? 'outline' : 'default'}
            disabled={busy || (requireReason && !validation.valid)}
            className={`h-11 ${confirmClass ?? ''}`}
          >
            {busy ? copy('Submitting…') : copy(confirmLabel)}
          </Button>
        </footer>
      </form>
    </div>,
    document.body,
  );
}
