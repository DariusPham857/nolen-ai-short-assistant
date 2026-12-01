import type { MoneyProjection } from '@nolen/contracts';

export type StageId = 'brief' | 'budget' | 'story' | 'production' | 'export' | 'costs';

export type LockCtx = {
  storyState: 'LOADING' | 'DRAFT' | 'PLANNED' | 'IN_REVIEW' | 'APPROVED' | null;
  shotsTotal: number;
  shotsWithApprovedSelectedVideo: number;
};

/** Returns a human-readable lock reason when a stage gate is unmet, otherwise null. */
export function stageLock(stage: StageId, ctx: LockCtx): string | null {
  if (ctx.storyState === 'LOADING') {
    return stage === 'production' || stage === 'export'
      ? 'Checking story approval status (Gate 1)…'
      : null;
  }
  switch (stage) {
    case 'production':
      return ctx.storyState !== 'APPROVED'
        ? 'Approve the story (Gate 1) before generating keyframes or videos.'
        : null;
    case 'export': {
      if (ctx.storyState !== 'APPROVED' || ctx.shotsTotal === 0) {
        return 'Approve the story (Gate 1) and complete shot production before exporting.';
      }
      const missing = Math.max(0, ctx.shotsTotal - ctx.shotsWithApprovedSelectedVideo);
      return missing > 0
        ? `${missing} shot(s) still need an approved active video (Gate 3).`
        : null;
    }
    default:
      return null;
  }
}

export interface StageBanner {
  reason: string;
  blocker: StageId | null;
}

/** Derives live stage lock banner content and blocker destination from current LockCtx. */
export function resolveStageBanner(stageId: StageId, ctx: LockCtx, available = true): StageBanner | null {
  const lockReason = stageLock(stageId, ctx);
  if (!available) {
    const blocker: StageId | null =
      ctx.storyState === 'LOADING'
        ? null
        : ctx.storyState !== 'APPROVED'
          ? 'story'
          : 'production';
    const reason =
      lockReason ??
      (stageId === 'export'
        ? 'Export & Assembly workspace (EP-06) is scheduled next after UI stabilization.'
        : 'Cost Audit & Usage Manifest workspace (EP-07) is scheduled after Export.');
    return { reason, blocker };
  }

  if (lockReason) {
    const blocker: StageId | null =
      ctx.storyState === 'LOADING'
        ? null
        : stageId === 'production'
          ? 'story'
          : 'production';
    return { reason: lockReason, blocker };
  }

  return null;
}

export interface BudgetSegments {
  spentPct: number;
  reservedPct: number;
  availablePct: number;
  overBudget: boolean;
}

function clampBps(value: bigint): number {
  if (value <= 0n) return 0;
  if (value >= 10000n) return 100;
  return Number(value) / 100;
}

/** Computes exact BigInt-derived percentage segments for the PinnedBudgetBar (DEC-P02). */
export function computeBudgetSegments(projection: MoneyProjection): BudgetSegments {
  const limit = BigInt(projection.budgetLimitUsdMicros);
  const spent = BigInt(projection.actualSpentUsdMicros);
  const reserved = BigInt(projection.reservedOpenUsdMicros);
  const headroom = BigInt(projection.headroomUsdMicros);
  const overBudget = headroom < 0n;

  if (limit <= 0n) {
    if (spent > 0n) {
      return { spentPct: 100, reservedPct: 0, availablePct: 0, overBudget };
    }
    if (reserved > 0n) {
      return { spentPct: 0, reservedPct: 100, availablePct: 0, overBudget };
    }
    return { spentPct: 0, reservedPct: 0, availablePct: 100, overBudget };
  }

  const spentBps = (spent * 10000n) / limit;
  const clampedSpentBps = spentBps > 10000n ? 10000n : spentBps < 0n ? 0n : spentBps;
  const remainingBps = 10000n - clampedSpentBps;
  const rawReservedBps = (reserved * 10000n) / limit;
  const clampedReservedBps = rawReservedBps > remainingBps ? remainingBps : rawReservedBps < 0n ? 0n : rawReservedBps;
  const availableBps = overBudget ? 0n : 10000n - clampedSpentBps - clampedReservedBps;

  return {
    spentPct: clampBps(clampedSpentBps),
    reservedPct: clampBps(clampedReservedBps),
    availablePct: clampBps(availableBps),
    overBudget,
  };
}

/** Monotonic sequence + version guard preventing delayed GET responses from overwriting newer PATCH snapshots. */
export function createBudgetSyncGuard() {
  let latestSeq = 0;
  let current: MoneyProjection | null = null;

  return {
    beginGet(): number {
      latestSeq += 1;
      return latestSeq;
    },
    acceptDirect(next: MoneyProjection): MoneyProjection {
      latestSeq += 1;
      if (!current || next.version >= current.version) {
        current = next;
      }
      return current;
    },
    acceptGet(token: number, next: MoneyProjection): MoneyProjection | null {
      if (token !== latestSeq) {
        return current;
      }
      if (current && next.version < current.version) {
        return current;
      }
      current = next;
      return current;
    },
    current(): MoneyProjection | null {
      return current;
    },
  };
}
