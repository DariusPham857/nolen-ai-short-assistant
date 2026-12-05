'use client';

import { storyStorageKey } from '../../lib/story-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  cameraAngleSchema,
  createShotSpecV2,
  filmDtoSchema,
  planProposalResponseSchema,
  parseStoryDraftEnvelope,
  storyContentSchema,
  saveStorySchema,
  upgradeBibleToV2,
  type BibleGroup,
  type CameraAngle,
  type Expected,
  type FilmDto,
  type GenerationPreviewResponse,
  type ReferenceAssetDto,
  type ShotSpec,
  type Storyboard,
  type StoryContent,
  type StoryProposalMeta,
  type StoryFilmBasis,
} from '@nolen/contracts';
import { ApiResponseError, readApiFailure, type WorkspaceErrorValue } from '../../lib/api';
import {
  EMPTY_SHOT_MEDIA_SUMMARY,
  buildShotMediaSummary,
  pickRateCardForMode,
  type ProductionLens,
  type RateCardLike,
  type ShotAssetSnapshotInput,
  type ShotAttemptSnapshotInput,
  type ShotMediaSummary,
} from '../../lib/production-stage';
import type { LockCtx } from '../../lib/stage-lock';
import { useBudget } from '../workstation/budget-context';
import { useWorkspaceLocale } from '../workstation/workspace-locale';

export { pickRateCardForMode, type ProductionLens, type ShotMediaSummary };

export const CAMERA_ANGLES = cameraAngleSchema.options;

export type Pending = { key: string; route: string; body: unknown };

export type PendingAttempt = {
  key: string;
  shotId: string;
  shotRevisionId: string;
  storyRevisionId: string;
  kind: 'IMAGE' | 'VIDEO';
  provider: string;
  rateCardSnapshotId: string;
  pricingUnits: number;
  executionMode: 'REPLAY' | 'LIVE';
  expectedPreviewHash: string;
  createdAt: number;
};

export type RateCardSummary = RateCardLike;

const ROUTES = ['revisions', 'mark-planned', 'submit-review', 'approve', 'waivers'];

/** Initial manual intent is visibly editable as StoryBible v2 + ShotSpec v2 with explicit EYE_LEVEL angle. */
export function manualStory(brief: string): StoryContent {
  const state = { locationId: 'location', lighting: 'Daylight', propIds: [], characterStates: [] };
  return storyContentSchema.parse({
    script: brief,
    storyBible: {
      schemaVersion: '2',
      narrative: 'Describe the visual direction',
      characters: [],
      wardrobes: [],
      props: [],
      locations: [{ id: 'location', name: 'Location', description: 'Describe the location', referenceAssetIds: [] }],
      styleRefs: [{ id: 'style', name: 'Style', description: 'Describe the visual style', referenceAssetIds: [] }],
    },
    scenes: [
      {
        clientRef: 'scene-1',
        title: 'Scene 1',
        shots: [
          {
            clientRef: 'shot-1',
            spec: createShotSpecV2({
              shotType: 'ESTABLISHING',
              durationSeconds: 30,
              prompt: brief,
              camera: { angle: 'EYE_LEVEL', framing: 'Wide', movement: 'Static' },
              styleRefId: 'style',
              subjectIds: [],
              locationId: 'location',
              continuity: { start: state, end: state },
            }),
          },
        ],
      },
    ],
  });
}

/** Restore only recognized command routes and request identities from tab-local storage. */
function pendingFrom(raw: string): Pending {
  const p: unknown = JSON.parse(raw);
  if (
    !p ||
    typeof p !== 'object' ||
    !('route' in p) ||
    typeof p.route !== 'string' ||
    !ROUTES.includes(p.route) ||
    !('key' in p) ||
    typeof p.key !== 'string' ||
    !/^[\da-f-]{36}$/i.test(p.key) ||
    !('body' in p)
  ) {
    throw new Error('Unreadable pending command');
  }
  return { route: p.route, key: p.key, body: p.body };
}

/** Maps a stable shot ID to its position in a saved revision or local draft. */
function findShotSelection(content: StoryContent | null, shotId: string | null) {
  if (!content || !shotId) return null;
  for (const [scene, item] of content.scenes.entries()) {
    const shot = item.shots.findIndex(candidate => candidate.id === shotId);
    if (shot >= 0) return { scene, shot };
  }
  return null;
}

/** Strangler state hook for StoryboardWorkspace; preserves optimistic locks, drafts, and retry identity. */
export function useStoryboardState(filmId: string, stage: 'story' | 'production') {
  const router = useRouter();
  const { copy } = useWorkspaceLocale();
  const { refresh: refreshBudget } = useBudget();
  const base = `/api/films/${filmId}`;
  const slot = storyStorageKey(filmId);
  const attemptSlot = `nolen-attempt-${filmId}`;

  const [film, setFilm] = useState<FilmDto | null>(null);
  const [storyBasis, setStoryBasis] = useState<StoryFilmBasis | undefined>();
  const [board, setBoard] = useState<Storyboard | null>(null);
  const [content, setContent] = useState<StoryContent | null>(null);
  const [token, setToken] = useState<Expected>({ expectedStoryRevisionId: null, expectedStateVersion: 0 });
  const [budget, setBudget] = useState('');
  const [error, setError] = useState<WorkspaceErrorValue>('');
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [pendingAttempt, setPendingAttempt] = useState<PendingAttempt | null>(null);
  const [storageBlocked, setStorageBlocked] = useState(false);
  const [historical, setHistorical] = useState(false);
  const [selected, setSelected] = useState({ scene: 0, shot: 0 });
  const [productionOnlyShotId, setProductionOnlyShotId] = useState<string | null>(null);
  const [selectedLens, setSelectedLens] = useState<ProductionLens>('keyframe');
  const [proposalMeta, setProposalMeta] = useState<StoryProposalMeta | null>(null);
  const [keyframeModalOpen, setKeyframeModalOpen] = useState(false);
  const [videoModalOpen, setVideoModalOpen] = useState(false);

  const [rateCards, setRateCards] = useState<RateCardSummary[]>([]);
  const [generatingKind, setGeneratingKind] = useState<'IMAGE' | 'VIDEO' | null>(null);
  const [generatingProgress, setGeneratingProgress] = useState<string | null>(null);
  const [generationError, setGenerationError] = useState<WorkspaceErrorValue | null>(null);
  const [executionMode, setExecutionMode] = useState<'REPLAY' | 'LIVE'>('REPLAY');
  const [selectedVideoProvider, setSelectedVideoProvider] = useState<'RUNWAY' | 'FAL_KLING' | 'LOCAL_PAN_ZOOM'>('RUNWAY');
  const [shotMediaCache, setShotMediaCache] = useState<
    Record<string, { storyRevisionId: string; shotRevisionId: string; summary: ShotMediaSummary }>
  >({});
  const [referenceAssets, setReferenceAssets] = useState<ReferenceAssetDto[]>([]);
  const [refLabel, setRefLabel] = useState('');
  const [refSourceNote, setRefSourceNote] = useState('');
  const [refLicenseUrl, setRefLicenseUrl] = useState('');
  const [refRightsConfirmed, setRefRightsConfirmed] = useState(false);
  const [refFile, setRefFile] = useState<File | null>(null);
  const [refUploading, setRefUploading] = useState(false);
  const [refError, setRefError] = useState<WorkspaceErrorValue | null>(null);
  const [bindSelections, setBindSelections] = useState<Record<string, string>>({});
  const [addShotPrompt, setAddShotPrompt] = useState<{ sceneIndex: number; angle: CameraAngle } | null>(null);
  const [duplicateV1Angle, setDuplicateV1Angle] = useState<CameraAngle | null>(null);
  const [imagePreview, setImagePreview] = useState<GenerationPreviewResponse | null>(null);
  const [videoPreview, setVideoPreview] = useState<GenerationPreviewResponse | null>(null);
  const [previewError, setPreviewError] = useState<WorkspaceErrorValue | null>(null);
  const [previewLoadingKind, setPreviewLoadingKind] = useState<'IMAGE' | 'VIDEO' | null>(null);

  const refreshTokensRef = useRef<Record<string, number>>({});
  const boardRef = useRef<Storyboard | null>(null);
  const contentRef = useRef<StoryContent | null>(null);
  const selectedShotIdRef = useRef<string | null>(null);
  const productionShotIdRef = useRef<string | null>(null);
  const previewTokensRef = useRef<{ IMAGE: number; VIDEO: number }>({ IMAGE: 0, VIDEO: 0 });

  boardRef.current = board;
  contentRef.current = content;
  const activeSelectedShotId = content?.scenes[selected.scene]?.shots[selected.shot]?.id ?? null;
  selectedShotIdRef.current = activeSelectedShotId;
  const productionContent = board?.active?.content ?? null;
  const productionSelection =
    findShotSelection(productionContent, productionOnlyShotId ?? activeSelectedShotId) ??
    { scene: productionContent?.scenes.findIndex(scene => scene.shots.length > 0) ?? 0, shot: 0 };
  const productionShot = productionContent?.scenes[productionSelection.scene]?.shots[productionSelection.shot];
  productionShotIdRef.current = stage === 'production' ? (productionShot?.id ?? null) : null;

  useEffect(() => {
    if (stage === 'story') setProductionOnlyShotId(null);
  }, [stage]);

  const shotMediaMap: Record<string, ShotMediaSummary> = {};
  if (board?.active) {
    for (const [shotId, entry] of Object.entries(shotMediaCache)) {
      if (entry.storyRevisionId === board.active.id && entry.shotRevisionId === board.active.shotRevisions[shotId]?.id) {
        shotMediaMap[shotId] = entry.summary;
      }
    }
  }

  const selectShotById = useCallback((shotId: string, lens?: ProductionLens) => {
    const draftSelection = findShotSelection(contentRef.current, shotId);
    setProductionOnlyShotId(draftSelection ? null : shotId);
    productionShotIdRef.current = shotId;
    if (draftSelection) {
      setSelected(draftSelection);
      selectedShotIdRef.current = shotId;
    }
    if (lens !== undefined) {
      setSelectedLens(lens);
    }
  }, []);

  const goToKeyframe = useCallback(
    (shotId: string) => {
      selectShotById(shotId, 'keyframe');
    },
    [selectShotById],
  );

  const refreshReferenceAssets = useCallback(async () => {
    try {
      const res = await fetch(`${base}/reference-assets`, { cache: 'no-store' });
      if (res.ok) {
        setReferenceAssets((await res.json()) as ReferenceAssetDto[]);
      }
    } catch {
      // Non-blocking
    }
  }, [base]);

  /** D4: Refresh only the acted-on shot, dropping out-of-order responses via monotonic per-shot tokens. */
  const refreshShot = useCallback(
    async (shotId: string, storyRevisionId: string, shotRevisionId: string) => {
      const isCurrent = () => {
        const active = boardRef.current?.active;
        return active?.id === storyRevisionId && active.shotRevisions[shotId]?.id === shotRevisionId;
      };
      if (!isCurrent()) return;
      const tokenVal = (refreshTokensRef.current[shotId] = (refreshTokensRef.current[shotId] ?? 0) + 1);
      try {
        const [assetsRes, attemptsRes] = await Promise.all([
          fetch(`${base}/shots/${shotId}/assets`, { cache: 'no-store' }),
          fetch(`${base}/shots/${shotId}/attempts`, { cache: 'no-store' }),
        ]);
        if (refreshTokensRef.current[shotId] !== tokenVal) return;

        const assets = assetsRes.ok ? ((await assetsRes.json()) as ShotAssetSnapshotInput[]) : [];
        const attempts = attemptsRes.ok ? ((await attemptsRes.json()) as ShotAttemptSnapshotInput[]) : [];
        const summary = buildShotMediaSummary({ assets, attempts, currentShotRevisionId: shotRevisionId });

        if (!isCurrent() || refreshTokensRef.current[shotId] !== tokenVal) return;
        setShotMediaCache(prev => ({ ...prev, [shotId]: { storyRevisionId, shotRevisionId, summary } }));
      } catch {
        // Non-blocking for badge display
      }
    },
    [base],
  );

  /** Reload authoritative state; populate expected Shot tokens for subsequent full-snapshot save. */
  const load = useCallback(
    async (revisionId?: string, restore = false) => {
      const response = await fetch(`${base}/storyboard${revisionId ? `/revisions/${revisionId}` : ''}`, {
        cache: 'no-store',
      });
      if (response.status === 401) {
        router.push(`/unlock?next=/films/${filmId}/storyboard`);
        return;
      }
      if (!response.ok) throw await readApiFailure(response);
      const b = (await response.json()) as Storyboard;
      boardRef.current = b;
      setBoard(b);
      setHistorical(Boolean(revisionId));
      const r = b.revision;
      let next = r ? structuredClone(r.content) : null;
      if (next && r) {
        for (const s of next.scenes.flatMap(sc => sc.shots)) {
          s.expectedShotRevisionId = r.shotRevisions[s.id!].id;
        }
      }
      let expected = { expectedStoryRevisionId: b.active?.id ?? null, expectedStateVersion: b.active?.stateVersion ?? 0 };
      let restored = false;
      let nextMeta: StoryProposalMeta | null = null;
      if (restore) {
        const raw = sessionStorage.getItem(`${slot}-draft`);
        if (raw) {
          const parsed = parseStoryDraftEnvelope(raw);
          next = parsed.content;
          expected = parsed.expected;
          nextMeta = parsed.proposalMeta;
          setStoryBasis(parsed.expectedFilmBasis);
          restored = true;
        }
      }

      // Preserve selected shotId across same-film reloads unless viewing historical revision or removed.
      let nextSelected = { scene: 0, shot: 0 };
      const preferredShotId = !revisionId ? selectedShotIdRef.current : null;
      if (preferredShotId && next) {
        for (let si = 0; si < next.scenes.length; si++) {
          const qi = next.scenes[si].shots.findIndex(s => s.id === preferredShotId);
          if (qi !== -1) {
            nextSelected = { scene: si, shot: qi };
            break;
          }
        }
      }
      setSelected(nextSelected);
      setContent(next);
      setToken(expected);
      setDirty(restored);
      setProposalMeta(nextMeta);
      if (b.active) {
        for (const [shotId, revision] of Object.entries(b.active.shotRevisions)) {
          void refreshShot(shotId, b.active.id, revision.id);
        }
      }
      void refreshReferenceAssets();
    },
    [base, filmId, refreshReferenceAssets, refreshShot, router, slot],
  );

  useEffect(() => {
    void (async () => {
      try {
        const raw = sessionStorage.getItem(`${slot}-pending`);
        if (raw) setPending(pendingFrom(raw));
        const rawAttempt = sessionStorage.getItem(attemptSlot);
        if (rawAttempt) {
          try {
            const parsed = JSON.parse(rawAttempt) as PendingAttempt;
            if (parsed && typeof parsed.key === 'string' && parsed.shotId && parsed.kind && typeof parsed.expectedPreviewHash === 'string') {
              setPendingAttempt(parsed);
            }
          } catch {
            // Ignore malformed tab-local attempt state
          }
        }
        await load(undefined, true);
        const response = await fetch(base, { cache: 'no-store' });
        if (response.ok) {
          const parsedFilm = filmDtoSchema.parse(await response.json());
          setFilm(parsedFilm);
          setBudget(parsedFilm.budgetLimitUsdMicros);
        }
        const rcRes = await fetch('/api/rate-cards', { cache: 'no-store' });
        if (rcRes.ok) setRateCards((await rcRes.json()) as RateCardSummary[]);
      } catch {
        setStorageBlocked(true);
        setError('Unable to restore the workspace. Reload or explicitly discard stored state.');
      }
    })();
  }, [attemptSlot, base, filmId, load, slot]);

  /** Draft persistence happens before the next network operation, preserving unsaved work on reload. */
  function persistDraft(nextToken: Expected, nextContent: StoryContent, nextMeta: StoryProposalMeta | null) {
    sessionStorage.setItem(`${slot}-draft`, JSON.stringify({ draftVersion: 1, ...nextToken, content: nextContent, proposalMeta: nextMeta, expectedFilmBasis: storyBasis }));
  }

  /** Bind new drafts to the Film inputs visible when the producer starts planning. */
  function startManualPlan() {
    if (!film) { setError('Wait for Film details before starting a story.'); return; }
    const basis = { brief: film.brief, durationTargetSeconds: film.durationTargetSeconds, aspectRatio: film.aspectRatio, styleNotes: film.styleNotes };
    const draft = manualStory('Describe the story');
    try {
      sessionStorage.setItem(`${slot}-draft`, JSON.stringify({ draftVersion: 1, ...token, content: draft, proposalMeta: null, expectedFilmBasis: basis }));
      setStoryBasis(basis);
      setContent(draft);
      setDirty(true);
    } catch { setStorageBlocked(true); setError('Tab storage is unavailable. Restore storage before sending changes.'); }
  }

  /** Rebind a preserved draft only after the producer reviews the latest Film inputs. */
  async function reviewFilmBasis() {
    if (!content || busy || pending || storageBlocked || historical) return;
    setBusy(true);
    try {
      const response = await fetch(base, { cache: 'no-store' });
      if (!response.ok) { setError(await readApiFailure(response)); return; }
      const current = filmDtoSchema.parse(await response.json());
      const basis = { brief: current.brief, durationTargetSeconds: current.durationTargetSeconds, aspectRatio: current.aspectRatio, styleNotes: current.styleNotes };
      if (!window.confirm(`${copy("Review Film inputs before saving your existing story.")}\n\n${copy("Brief")}: ${basis.brief}\n${copy("Duration")}: ${basis.durationTargetSeconds}s\n${copy("Aspect ratio")}: ${basis.aspectRatio}\n${copy("Style")}: ${basis.styleNotes ?? copy("None")}\n\n${copy("Use these inputs for this draft?")}`)) return;
      sessionStorage.setItem(`${slot}-draft`, JSON.stringify({ draftVersion: 1, ...token, content, proposalMeta, expectedFilmBasis: basis }));
      setFilm(current);
      setStoryBasis(basis);
      setError('');
    } catch { setError('Unable to review Film inputs. Your draft is still available.'); }
    finally { setBusy(false); }
  }

  function edit(change: (draft: StoryContent) => void) {
    if (!content) return;
    const next = structuredClone(content);
    change(next);
    setContent(next);
    setDirty(true);
    const nextMeta = proposalMeta ? { ...proposalMeta, findingsStale: true } : null;
    if (nextMeta) setProposalMeta(nextMeta);
    try {
      persistDraft(token, next, nextMeta);
    } catch {
      setStorageBlocked(true);
      setError('Tab storage is unavailable. Restore storage before sending changes.');
    }
  }

  async function send(p: Pending) {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`${base}/storyboard/${p.route}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': p.key },
        body: JSON.stringify(p.body),
      });
      if (response.status >= 500) {
        const failure = await readApiFailure(response);
        setError(new ApiResponseError(`${failure.message} Outcome is uncertain; retry the same request.`, failure.code));
        return;
      }
      if (response.status >= 400 && response.status < 500 && p.route === 'revisions') {
        const saved = saveStorySchema.parse(p.body);
        const stored = sessionStorage.getItem(`${slot}-draft`);
        if (!stored) {
          sessionStorage.setItem(`${slot}-draft`, JSON.stringify({ draftVersion: 1, ...saved, proposalMeta: null }));
          setContent(saved.content);
          setToken({ expectedStoryRevisionId: saved.expectedStoryRevisionId, expectedStateVersion: saved.expectedStateVersion });
          setStoryBasis(saved.expectedFilmBasis);
          setProposalMeta(null);
          setDirty(true);
        }
      }
      sessionStorage.removeItem(`${slot}-pending`);
      setPending(null);
      if (response.status === 401) {
        router.push(`/unlock?next=/films/${filmId}/storyboard`);
        return;
      }
      if (!response.ok) {
        setError(await readApiFailure(response));
        return;
      }
      sessionStorage.removeItem(`${slot}-draft`);
      await load();
    } catch {
      setError('Connection lost. Outcome is uncertain; retry the same request.');
    } finally {
      setBusy(false);
    }
  }

  function mutate(route: string, body: unknown) {
    const p = { key: crypto.randomUUID(), route, body };
    try {
      sessionStorage.setItem(`${slot}-pending`, JSON.stringify(p));
      setPending(p);
      void send(p);
    } catch {
      setStorageBlocked(true);
      setError('Cannot persist retry identity; nothing was sent.');
    }
  }

  async function requestProposal(mode: 'FIXTURE' | 'GEMINI_FREE_PLANNER') {
    if (!film) { setError('Wait for Film details before starting a story.'); return; }
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`${base}/storyboard/plan-proposals`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Nolen-Story-Basis': '1' },
        body: JSON.stringify({ ...token, mode }),
      });
      if (!response.ok) throw await readApiFailure(response);
      const result = planProposalResponseSchema.parse(await response.json());
      const basis = result.filmBasis;
      if (!basis) throw new Error('Film inputs could not be verified. Review the Film before saving this proposal.');
      const nextMeta: StoryProposalMeta = { provenance: result.provenance, findings: result.findings ?? [], findingsStale: false };
      try {
        sessionStorage.setItem(`${slot}-draft`, JSON.stringify({ draftVersion: 1, ...token, content: result.content, proposalMeta: nextMeta, expectedFilmBasis: basis }));
      } catch {
        setStorageBlocked(true);
        setError('Tab storage is unavailable. Restore storage before sending changes.');
        return;
      }
      setContent(result.content);
      setStoryBasis(basis);
      setDirty(true);
      setProposalMeta(nextMeta);
      setSelected({ scene: 0, shot: 0 });
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : mode === 'GEMINI_FREE_PLANNER'
            ? 'Unable to generate Gemini proposal'
            : 'Unable to load fixture',
      );
    } finally {
      setBusy(false);
    }
  }

  async function revalidate() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`${base}/continuity/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...token, context: 'STORY_APPROVAL' }),
      });
      if (!response.ok) throw await readApiFailure(response);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e : 'Validation unavailable');
    } finally {
      setBusy(false);
    }
  }

  /** Explicit abandonment acknowledges that an uncertain command may already have committed. */
  function confirmDiscard() {
    try {
      sessionStorage.removeItem(`${slot}-pending`);
      sessionStorage.removeItem(`${slot}-draft`);
      setPending(null);
      setStorageBlocked(false);
      void load().catch(() => setError('Reload failed.'));
    } catch {
      setError('Storage is still unavailable.');
    }
  }

  /** Discards tab-local pending attempt retry key after explicit producer confirmation. */
  function discardPendingAttempt() {
    try {
      sessionStorage.removeItem(attemptSlot);
    } catch {
      // Ignore storage cleanup errors when clearing local attempt pointer
    }
    setPendingAttempt(null);
  }

  /** Clears tab-local story draft and reloads the active server revision. */
  function reloadCurrentRevision() {
    try {
      sessionStorage.removeItem(`${slot}-draft`);
    } catch {
      // Ignore if session storage is unavailable during reload
    }
    void load().catch(() => setError('Reload failed.'));
  }

  const disabled = !film || busy || Boolean(pending) || storageBlocked || historical;
  const historicalValidation = Boolean(board?.validation && board.validation.ruleSetVersion !== board.currentRuleSetVersion);
  const shot = content?.scenes[selected.scene]?.shots[selected.shot];
  const updateShot = (f: (s: ShotSpec) => void) => edit(c => f(c.scenes[selected.scene].shots[selected.shot].spec));
  const total = content?.scenes.flatMap(s => s.shots).reduce((n, s) => n + s.spec.durationSeconds, 0) ?? 0;

  const fetchPreview = useCallback(
    async (kind: 'IMAGE' | 'VIDEO'): Promise<GenerationPreviewResponse | null> => {
      if (!productionShot?.id || !board?.active || board.active.state !== 'APPROVED') return null;
      const sRev = board.active.shotRevisions[productionShot.id];
      if (!sRev) return null;

      const targetProvider = kind === 'IMAGE' ? 'GEMINI' : selectedVideoProvider;
      const targetCard = pickRateCardForMode(rateCards, kind, targetProvider, executionMode);
      if (!targetCard) return null;

      const previewToken = (previewTokensRef.current[kind] += 1);
      setPreviewLoadingKind(kind);
      setPreviewError(null);
      try {
        const res = await fetch(`${base}/generation-previews`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            storyRevisionId: board.active.id,
            shotRevisionId: sRev.id,
            kind,
            rateCardSnapshotId: targetCard.id,
            pricingUnits: kind === 'VIDEO' ? productionShot.spec.durationSeconds : 1,
            executionMode,
          }),
        });
        if (previewTokensRef.current[kind] !== previewToken) return null;
        if (!res.ok) {
          const msg = await readApiFailure(res);
          setPreviewError(msg);
          if (kind === 'IMAGE') setImagePreview(null);
          else setVideoPreview(null);
          return null;
        }
        const data = (await res.json()) as GenerationPreviewResponse;
        if (previewTokensRef.current[kind] !== previewToken) return null;
        if (kind === 'IMAGE') setImagePreview(data);
        else setVideoPreview(data);
        return data;
      } catch {
        if (previewTokensRef.current[kind] === previewToken) {
          setPreviewError('Failed to fetch server generation preview.');
        }
        return null;
      } finally {
        if (previewTokensRef.current[kind] === previewToken) {
          setPreviewLoadingKind(null);
        }
      }
    },
    [base, board, executionMode, rateCards, selectedVideoProvider, productionShot],
  );

  const activeShotIdForEffect = productionShot?.id;
  const activeShotRevIdForEffect =
    activeShotIdForEffect && board?.active ? board.active.shotRevisions[activeShotIdForEffect]?.id : undefined;
  const activeStoryIdForEffect = board?.active?.id;
  const activeStoryStateForEffect = board?.active?.state;
  const activeShotMedia = activeShotIdForEffect ? shotMediaMap[activeShotIdForEffect] : undefined;
  const activeKeyframeApproved = Boolean(activeShotMedia?.keyframeApproved);
  const hasImageCard = Boolean(pickRateCardForMode(rateCards, 'IMAGE', 'GEMINI', executionMode));
  const hasVideoCard = Boolean(pickRateCardForMode(rateCards, 'VIDEO', selectedVideoProvider, executionMode));

  useEffect(() => {
    previewTokensRef.current.IMAGE += 1;
    previewTokensRef.current.VIDEO += 1;
    setImagePreview(null);
    setVideoPreview(null);
    setPreviewError(null);
    setPreviewLoadingKind(null);
    if (stage !== 'production' || activeStoryStateForEffect !== 'APPROVED' || !activeStoryIdForEffect || !activeShotRevIdForEffect || historical) return;
    if (hasImageCard) void fetchPreview('IMAGE');
    if (hasVideoCard && activeKeyframeApproved) void fetchPreview('VIDEO');
  }, [
    activeStoryIdForEffect,
    activeStoryStateForEffect,
    activeShotRevIdForEffect,
    executionMode,
    selectedVideoProvider,
    activeKeyframeApproved,
    hasImageCard,
    hasVideoCard,
    historical,
    stage,
    fetchPreview,
  ]);

  async function handleReferenceUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!refFile) {
      setRefError('Select a PNG, JPEG, or WebP file.');
      return;
    }
    setRefUploading(true);
    setRefError(null);
    try {
      const form = new FormData();
      form.set('file', refFile);
      form.set('label', refLabel.trim());
      form.set('sourceNote', refSourceNote.trim());
      if (refLicenseUrl.trim()) form.set('licenseUrl', refLicenseUrl.trim());
      form.set('rightsConfirmed', refRightsConfirmed ? 'true' : 'false');

      const res = await fetch(`${base}/reference-assets`, {
        method: 'POST',
        body: form,
      });
      if (!res.ok) throw await readApiFailure(res);
      setRefLabel('');
      setRefSourceNote('');
      setRefLicenseUrl('');
      setRefRightsConfirmed(false);
      setRefFile(null);
      await refreshReferenceAssets();
    } catch (err: unknown) {
      setRefError(err instanceof Error ? err : 'Reference upload failed');
    } finally {
      setRefUploading(false);
    }
  }

  function handleBindReference(
    group: BibleGroup,
    defId: string,
    confirmedV1Upgrade = false,
  ): 'BOUND' | 'NEEDS_V1_UPGRADE_CONFIRM' | 'NO_ASSET' {
    if (!content) return 'NO_ASSET';
    const selectedAssetId = bindSelections[`${group}:${defId}`] ?? referenceAssets[0]?.id;
    if (!selectedAssetId) {
      setError('Upload a reference image before binding.');
      return 'NO_ASSET';
    }
    if (content.storyBible.schemaVersion === '1') {
      if (!confirmedV1Upgrade) {
        return 'NEEDS_V1_UPGRADE_CONFIRM';
      }
      edit(c => {
        c.storyBible = upgradeBibleToV2(c.storyBible, { group, id: defId, assetId: selectedAssetId });
      });
      return 'BOUND';
    }
    edit(c => {
      if (c.storyBible.schemaVersion !== '2') return;
      const item = c.storyBible[group].find(x => x.id === defId);
      if (item && !item.referenceAssetIds.includes(selectedAssetId)) {
        item.referenceAssetIds.push(selectedAssetId);
      }
    });
    return 'BOUND';
  }

  async function handleGenerate(kind: 'IMAGE' | 'VIDEO', retryPending?: PendingAttempt) {
    const shot = productionShot;
    if (!shot?.id || board?.active?.state !== 'APPROVED' || historical) return;
    const shotRev = board.active.shotRevisions[shot.id];
    if (!shotRev) return;

    const currentMedia = shotMediaMap[shot.id] ?? EMPTY_SHOT_MEDIA_SUMMARY;
    if (kind === 'VIDEO' && !currentMedia.keyframeApproved) {
      setGenerationError(
        'All available video providers (Runway I2V, fal Kling I2V, Local Pan/Zoom) require an approved reference keyframe before video generation.',
      );
      return;
    }

    setGeneratingKind(kind);
    setGeneratingProgress('QUEUED');
    setGenerationError(null);

    let activePending = retryPending;
    if (!activePending && pendingAttempt && pendingAttempt.shotId === shot.id && pendingAttempt.kind === kind) {
      activePending = pendingAttempt;
    }

    // Fail closed: if an unresolved pending attempt exists on another shot or kind,
    // prevent fresh generation to avoid overwriting stored retry identity and causing duplicate charges.
    if (!activePending && pendingAttempt) {
      setGeneratingKind(null);
      setGeneratingProgress(null);
      setGenerationError(
        `Cannot start generation: an unresolved attempt is pending on shot "${pendingAttempt.shotId}" (${pendingAttempt.kind}). Resolve or discard it before creating new attempts.`,
      );
      return;
    }

    let record: PendingAttempt;
    if (activePending) {
      record = activePending;
    } else {
      const targetProvider = kind === 'IMAGE' ? 'GEMINI' : selectedVideoProvider;
      const targetCard = pickRateCardForMode(rateCards, kind, targetProvider, executionMode);
      if (!targetCard) {
        setGeneratingKind(null);
        setGeneratingProgress(null);
        setGenerationError(
          executionMode === 'LIVE' && targetProvider !== 'LOCAL_PAN_ZOOM'
            ? `LIVE execution is unavailable for ${targetProvider}; select LOCAL_PAN_ZOOM for verified $0 local synthesis or switch to REPLAY.`
            : `No active rate card found for provider ${targetProvider} (${kind}). Generation aborted.`,
        );
        return;
      }

      const activePreview = kind === 'IMAGE' ? imagePreview : videoPreview;
      const resolvedPreview =
        activePreview &&
        activePreview.template.storyRevisionId === board.active.id &&
        activePreview.template.shotRevisionId === shotRev.id &&
        activePreview.template.rateCardSnapshotId === targetCard.id &&
        activePreview.template.executionMode === executionMode
          ? activePreview
          : await fetchPreview(kind);

      if (!resolvedPreview) {
        setGeneratingKind(null);
        setGeneratingProgress(null);
        setGenerationError('Authoritative server preview is required before generating.');
        return;
      }

      record = {
        key: crypto.randomUUID(),
        shotId: shot.id,
        shotRevisionId: shotRev.id,
        storyRevisionId: board.active.id,
        kind,
        provider: targetProvider,
        rateCardSnapshotId: targetCard.id,
        pricingUnits: kind === 'VIDEO' ? Math.max(1, shot.spec.durationSeconds) : 1,
        executionMode,
        expectedPreviewHash: resolvedPreview.previewHash,
        createdAt: Date.now(),
      };

      try {
        sessionStorage.setItem(attemptSlot, JSON.stringify(record));
        setPendingAttempt(record);
      } catch {
        setStorageBlocked(true);
        setGeneratingKind(null);
        setGeneratingProgress(null);
        setGenerationError('Tab storage is unavailable. Cannot safely dispatch billable attempt without guaranteed retry identity.');
        return;
      }
    }

    try {
      const res = await fetch(`${base}/attempts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': record.key,
        },
        body: JSON.stringify({
          storyRevisionId: record.storyRevisionId,
          shotRevisionId: record.shotRevisionId,
          kind: record.kind,
          rateCardSnapshotId: record.rateCardSnapshotId,
          pricingUnits: record.pricingUnits,
          executionMode: record.executionMode,
          expectedPreviewHash: record.expectedPreviewHash,
        }),
      });

      if (res.status === 409) {
        const cloned = res.clone();
        const errBody = (await cloned.json().catch(() => null)) as { error?: { code?: string } } | null;
        if (errBody?.error?.code === 'GENERATION_PREVIEW_STALE') {
          try {
            sessionStorage.removeItem(attemptSlot);
          } catch {}
          setPendingAttempt(null);
          if (kind === 'IMAGE') setImagePreview(null);
          else setVideoPreview(null);
          void load();
        }
      }

      if (!res.ok) throw await readApiFailure(res);
      void refreshBudget();
      const receipt = (await res.json()) as { attemptId: string };
      const attemptId = receipt.attemptId;

      try {
        sessionStorage.removeItem(attemptSlot);
        setPendingAttempt(null);
      } catch {
        // Ignore
      }

      void refreshShot(record.shotId, record.storyRevisionId, record.shotRevisionId);

      let finalState = 'QUEUED';
      for (let i = 0; i < 40; i++) {
        await new Promise(r => setTimeout(r, 1500));
        const pollRes = await fetch(`/api/attempts/${attemptId}/financials`, { cache: 'no-store' });
        if (pollRes.ok) {
          const pollData = (await pollRes.json()) as { state: string };
          finalState = pollData.state;
          setGeneratingProgress(finalState);
          if (finalState === 'SUCCEEDED' || finalState === 'FAILED' || finalState === 'CANCELED') break;
        }
      }

      void refreshBudget();
      void refreshShot(record.shotId, record.storyRevisionId, record.shotRevisionId);

      if (finalState === 'SUCCEEDED') {
        const active = boardRef.current?.active;
        if (productionShotIdRef.current === record.shotId &&
            active?.id === record.storyRevisionId &&
            active.shotRevisions[record.shotId]?.id === record.shotRevisionId) {
          if (kind === 'IMAGE') setKeyframeModalOpen(true);
          else setVideoModalOpen(true);
        }
      } else if (finalState === 'FAILED' || finalState === 'CANCELED') {
        throw new Error('Generation failed in background worker.');
      } else {
        throw new Error('Generation timed out. Check review modal later.');
      }
    } catch (err: unknown) {
      setGenerationError(err instanceof Error ? err : 'Generation failed');
    } finally {
      setGeneratingKind(null);
      setGeneratingProgress(null);
    }
  }

  const allShots = productionContent?.scenes.flatMap(s => s.shots) ?? [];
  const shotsWithApprovedSelectedVideo = allShots.filter(s => (s.id ? shotMediaMap[s.id]?.videoApproved : false)).length;
  const lockCtx: LockCtx = {
    storyState: board?.active?.state ?? null,
    shotsTotal: allShots.length,
    shotsWithApprovedSelectedVideo,
  };

  const currentMedia = shot?.id
    ? (shotMediaMap[shot.id] ?? EMPTY_SHOT_MEDIA_SUMMARY)
    : EMPTY_SHOT_MEDIA_SUMMARY;
  const shotRev = shot?.id && board?.revision ? board.revision.shotRevisions[shot.id] : null;
  const isStoryApproved = board?.active?.state === 'APPROVED';
  const isKeyframeRequired = shotRev?.policy.effectiveRequirement === 'REQUIRED';
  const isVideoBlockedByKeyframe = !currentMedia.keyframeApproved;
  const activeVideoRateCard = pickRateCardForMode(rateCards, 'VIDEO', selectedVideoProvider, executionMode);
  const activeImageRateCard = pickRateCardForMode(rateCards, 'IMAGE', 'GEMINI', executionMode);

  return {
    film,
    board,
    content,
    setContent,
    token,
    storyBasis,
    startManualPlan,
    reviewFilmBasis,
    budget,
    error,
    setError,
    busy,
    dirty,
    setDirty,
    pending,
    pendingAttempt,
    setPendingAttempt,
    storageBlocked,
    historical,
    selected,
    setSelected,
    productionContent,
    productionSelection,
    productionShot,
    selectedLens,
    setSelectedLens,
    selection: { shotId: shot?.id ?? null, lens: selectedLens },
    selectShotById,
    goToKeyframe,
    proposalMeta,
    keyframeModalOpen,
    setKeyframeModalOpen,
    videoModalOpen,
    setVideoModalOpen,
    rateCards,
    generatingKind,
    generatingProgress,
    generationError,
    setGenerationError,
    executionMode,
    setExecutionMode,
    selectedVideoProvider,
    setSelectedVideoProvider,
    shotMediaMap,
    referenceAssets,
    refLabel,
    setRefLabel,
    refSourceNote,
    setRefSourceNote,
    refLicenseUrl,
    setRefLicenseUrl,
    refRightsConfirmed,
    setRefRightsConfirmed,
    refFile,
    setRefFile,
    refUploading,
    refError,
    bindSelections,
    setBindSelections,
    addShotPrompt,
    setAddShotPrompt,
    duplicateV1Angle,
    setDuplicateV1Angle,
    imagePreview,
    videoPreview,
    previewError,
    previewLoadingKind,
    slot,
    attemptSlot,
    disabled,
    historicalValidation,
    shot,
    total,
    currentMedia,
    shotRev,
    isStoryApproved,
    isKeyframeRequired,
    isVideoBlockedByKeyframe,
    activeVideoRateCard,
    activeImageRateCard,
    lockCtx,
    load,
    edit,
    send,
    mutate,
    requestProposal,
    revalidate,
    confirmDiscard,
    discardPendingAttempt,
    reloadCurrentRevision,
    updateShot,
    fetchPreview,
    handleReferenceUpload,
    handleBindReference,
    handleGenerate,
    refreshShot,
    refreshBudget,
  };
}
