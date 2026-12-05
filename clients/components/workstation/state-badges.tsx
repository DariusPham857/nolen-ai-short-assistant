'use client';
import { useWorkspaceLocale } from './workspace-locale';

export type StoryStateValue = 'DRAFT' | 'PLANNED' | 'IN_REVIEW' | 'APPROVED';
export type AttemptStateValue =
  | 'QUEUED'
  | 'SUBMITTED'
  | 'SUBMISSION_UNCERTAIN'
  | 'RUNNING'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'CANCELED';
export type AssetReviewDecisionValue = 'APPROVED' | 'REJECTED' | 'PENDING_REVIEW' | null;

/** StoryRevision lifecycle badge (never merged with Attempt or AssetReview). */
export function StoryStateBadge({
  state,
  historical = false,
}: {
  state: StoryStateValue | null | undefined;
  historical?: boolean;
}) {
  if (!state) {
    return (
      <span className="inline-flex items-center rounded border border-studio-700 bg-studio-900 px-2 py-0.5 text-[11px] font-medium text-studio-400">
        NO PLAN
      </span>
    );
  }
  const tone =
    state === 'APPROVED'
      ? 'border-emerald-700/70 bg-emerald-950/70 text-emerald-300'
      : state === 'IN_REVIEW' || state === 'PLANNED'
        ? 'border-amber-700/70 bg-amber-950/70 text-amber-300'
        : 'border-studio-700 bg-studio-900 text-studio-300';
  return (
    <span className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium ${tone}`}>
      {historical ? `History · ${state}` : state}
    </span>
  );
}

/** Generation Attempt execution state badge (DEC-P01). */
export function AttemptStateBadge({ state }: { state: AttemptStateValue }) {
  const tone =
    state === 'SUCCEEDED'
      ? 'border-emerald-700/70 bg-emerald-950/70 text-emerald-300'
      : state === 'FAILED' || state === 'CANCELED'
        ? 'border-rose-700/70 bg-rose-950/70 text-rose-300'
        : state === 'SUBMISSION_UNCERTAIN'
          ? 'border-amber-600 bg-amber-950/90 text-amber-200'
          : 'border-amber-700/60 bg-amber-950/50 text-amber-300';
  return (
    <span className={`inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium ${tone}`}>
      {state}
    </span>
  );
}

/** Producer AssetReview badge; renders ONLY when an asset attempt has SUCCEEDED (DEC-P01). */
export function AssetReviewBadge({
  attemptState,
  decision,
}: {
  attemptState: AttemptStateValue;
  decision: AssetReviewDecisionValue;
}) {
  if (attemptState !== 'SUCCEEDED') return null;
  const label = decision ?? 'PENDING_REVIEW';
  const tone =
    label === 'APPROVED'
      ? 'border-emerald-700/70 bg-emerald-950/70 text-emerald-300'
      : label === 'REJECTED'
        ? 'border-rose-700/70 bg-rose-950/70 text-rose-300'
        : 'border-amber-700/70 bg-amber-950/70 text-amber-300';
  return (
    <span className={`inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium ${tone}`}>
      {label === 'PENDING_REVIEW' ? 'PENDING REVIEW' : label}
    </span>
  );
}

/** Deterministic Keyframe Gate Policy indicator (DEC-P03). */
export function KeyframePolicyBadge({ requirement }: { requirement: 'REQUIRED' | 'OPTIONAL' }) {
  const { copy } = useWorkspaceLocale();
  const tone =
    requirement === 'REQUIRED'
      ? 'border-amber-700/60 bg-amber-950/60 text-amber-300'
      : 'border-studio-700 bg-studio-900 text-studio-400';
  return (
    <span
      className={`inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium ${tone}`}
      title={
        requirement === 'REQUIRED'
          ? copy("Keyframe approval required before video generation (DEC-P03).")
          : copy("Low-risk shot policy; video generation still requires an approved keyframe.")
      }
    >
      {requirement} KEYFRAME
    </span>
  );
}

/** Honest execution mode indicator (DEC-P05). */
export function ExecutionModeBadge({ mode }: { mode: 'REPLAY' | 'LIVE' }) {
  const { copy } = useWorkspaceLocale();
  if (mode === 'REPLAY') {
    return (
      <span
        data-testid="execution-mode-badge"
        className="inline-flex items-center gap-1.5 rounded border border-violet-700/70 bg-violet-950/70 px-2 py-0.5 font-mono text-[11px] font-semibold text-violet-300"
      >
        {copy('REPLAY · PRE-RECORDED FIXTURES')}
      </span>
    );
  }
  return (
    <span
      data-testid="execution-mode-badge"
      className="inline-flex items-center gap-1.5 rounded border border-emerald-700/70 bg-emerald-950/60 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-300"
    >
      <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
      LIVE
    </span>
  );
}
