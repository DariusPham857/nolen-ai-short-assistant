'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { moneyProjectionSchema, type MoneyProjection } from '@nolen/contracts';
import { readApiFailure, type WorkspaceErrorValue } from '../../lib/api';
import { createBudgetSyncGuard } from '../../lib/stage-lock';

interface BudgetContextValue {
  snapshot: MoneyProjection | null;
  loading: boolean;
  error: WorkspaceErrorValue;
  unauthorized: boolean;
  refresh: () => Promise<void>;
  setSnapshotDirect: (next: MoneyProjection) => void;
}

const BudgetContext = createContext<BudgetContextValue | null>(null);

/** Single source of truth for integer-micros MoneyProjection state across workstation surfaces (DEC-P02). */
export function BudgetProvider({ filmId, source = 'budget', children }: {
  filmId: string;
  source?: 'budget' | 'costs/summary';
  children: React.ReactNode;
}) {
  const [snapshot, setSnapshot] = useState<MoneyProjection | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<WorkspaceErrorValue>('');
  const [unauthorized, setUnauthorized] = useState(false);

  const guardRef = useRef(createBudgetSyncGuard());
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    guardRef.current = createBudgetSyncGuard();
    setSnapshot(null);
    setError('');
    setUnauthorized(false);
    setLoading(true);
  }, [filmId]);

  const setSnapshotDirect = useCallback((next: MoneyProjection) => {
    abortRef.current?.abort();
    abortRef.current = null;
    const accepted = guardRef.current.acceptDirect(next);
    setSnapshot(accepted);
    setError('');
    setUnauthorized(false);
    setLoading(false);
  }, []);

  const refresh = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const token = guardRef.current.beginGet();
    setLoading(true);

    try {
      const res = await fetch(`/api/films/${filmId}/${source}`, {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (res.status === 401) {
        setUnauthorized(true);
        return;
      }
      if (!res.ok) {
        const msg = await readApiFailure(res);
        setError(msg);
        return;
      }
      const parsed = moneyProjectionSchema.safeParse(await res.json());
      if (controller.signal.aborted) return;
      if (parsed.success) {
        const accepted = guardRef.current.acceptGet(token, parsed.data);
        if (accepted) setSnapshot(accepted);
        setError('');
        setUnauthorized(false);
      } else {
        setError('Invalid budget snapshot');
      }
    } catch {
      if (!controller.signal.aborted) {
        setError('Unable to load budget.');
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [filmId, source]);

  useEffect(() => {
    void refresh();
    return () => {
      abortRef.current?.abort();
    };
  }, [refresh]);

  return (
    <BudgetContext.Provider value={{ snapshot, loading, error, unauthorized, refresh, setSnapshotDirect }}>
      {children}
    </BudgetContext.Provider>
  );
}

/** Read current film budget context; throws if mounted outside BudgetProvider. */
export function useBudget(): BudgetContextValue {
  const ctx = useContext(BudgetContext);
  if (!ctx) {
    throw new Error('useBudget must be used inside BudgetProvider');
  }
  return ctx;
}
