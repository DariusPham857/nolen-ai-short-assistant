# UI-04 Plan: Locked Decisions (Production stage)

Status: LOCKED_PLAN
Source: [UI-001 spec](spec.md), [UI-001 tasks](tasks.md), [DESIGN.md](../../docs/design/DESIGN.md)
Baseline: branch `feature/ui-redesign`, commit `5479931`.
Supersedes the earlier proposal ("render `StoryStage` and `ProductionStage` together + `Inspect cut N` labels").

---

## D1. One stage rendered at a time

- Only the active stage component is mounted. Do **not** use `hidden` (the DOM stays and locators can still collide).
- Each stage is a named region:

```tsx
<section aria-label="Story & Bible">…</section>
<section aria-label="Production">…</section>
```

- Matrix rows keep the accessible name `Shot N` (role `button`). No `Inspect cut N`.
- After `Approve story` succeeds, show a **`Go to Production →`** CTA in the Story stage. Do not switch stage automatically.
- Stepper items stay `role="button"` (current [film-shell.tsx](../../clients/components/workstation/film-shell.tsx)), and stay clickable when locked (reason banner, see D2).

---

## D2. Stage and selection state lives in `useStoryboardState` (workspace level)

Unmounting a stage destroys its local React state, so everything that must survive a stage switch is owned by [use-storyboard-state.ts](../../clients/components/storyboard/use-storyboard-state.ts):

| State | Owner | Notes |
|---|---|---|
| Story draft + `dirty` + `expectedStoryRevisionId` | `useStoryboardState` | Existing `sessionStorage` draft recovery unchanged |
| Selection `{ shotId, lens }` | `useStoryboardState` | `lens: 'continuity' \| 'keyframe' \| 'video'` (kept synchronized with `{ scene, shot }` index lookup for `StoryStage`) |
| `pendingAttempt` / retry identity | `useStoryboardState` | Keyed per `shotId + kind`; unchanged by stage switch |
| Per-shot media snapshot | `useStoryboardState` | `Record<shotId, ShotMediaSummary>` |
| Active stage | **URL hash** (derived) | See D3 |

Stage-local UI state (scroll position, filters) may reset on switch; accepted.

---

## D3. Deep link `#production`

- Only plain hashes: `#story`, `#production`. No `#/path`, no `key=value`.
- The hash is never sent to the server, so read it on the client only (avoid SSR hydration mismatch in Next.js):

```tsx
const [stage, setStage] = useState<'story' | 'production'>('story'); // SSR-safe default

useEffect(() => {
  const read = () => setStage(location.hash === '#production' ? 'production' : 'story');
  read();                                   // direct open + reload
  window.addEventListener('hashchange', read);
  return () => window.removeEventListener('hashchange', read);
}, []);

const goTo = (s: 'story' | 'production') => { location.hash = s; };
```

- `#production` while Story is not `APPROVED`: render the Production region (`<section aria-label="Production">`) with the lock banner (reason + button to Story), not the matrix.
- Unsaved draft + switching stage: no `beforeunload` prompt needed for in-app switches (draft is in the hook); reload relies on existing `sessionStorage` recovery.

---

## D4. Per-shot media snapshot (no backend change)

Source of truth ([asset repository](../../servers/src/assets/repository.ts)):

- **Provider and attempt state:** latest attempt with kind `VIDEO` (and `IMAGE` for the keyframe cell) of the **current `ShotRevision`**. Not the selected asset's provider.
- **Thumbnail / `mediaUrl`:** the selected asset.
- Enriched `ShotMediaSummary`: `mediaUrl` (selected keyframe / selected video URLs), `latestKeyframeAttemptState`, `latestVideoAttemptState`, `latestVideoProvider` (plus existing `keyframeApproved`, `keyframePending`, `videoApproved`, `videoPending`, `attemptsCount`).

Refresh rules:

```ts
// After generate / review / change selected asset: refresh only the acted-on shot.
async function refreshShot(shotId: string) {
  const token = (refreshTokens.current[shotId] = (refreshTokens.current[shotId] ?? 0) + 1);
  const next = await fetchShotMedia(shotId);          // /assets + /attempts for that shot
  if (refreshTokens.current[shotId] !== token) return; // stale response, drop it
  setMedia((m) => ({ ...m, [shotId]: next }));
}
```

- Must be correct when the Producer selects another shot while the request is in flight (state is keyed by `shotId`, never by "currently selected").
- Locked video cell (keyframe not `APPROVED`): **Go to Keyframe** sets `selection = { shotId: <that row>, lens: 'keyframe' }`, i.e. opens the inspector of that row, not of the previously selected shot.

---

## D5. Cost display

- Reuse `formatMicros` from `@nolen/contracts` ([index.ts](../../packages/contracts/src/index.ts); accepts string, converts to `BigInt` internally). Do not add a second formatter.
- Add unit test cases for `0`, `3500`, `120000` micros in [index.test.ts](../../packages/contracts/src/index.test.ts).
- Attempt DTO has no price field: take the estimate from the existing preview (`use-storyboard-state.ts` preview) or rate card (`BigInt(unitPriceUsdMicros) * BigInt(pricingUnits)`).
- `LOCAL_PAN_ZOOM` renders `$0.000000` (it is genuinely zero).
- If an estimate is unavailable for another provider, render `—`, **never `$0.000000`**.
- `Cheapest` label: shown only when at least 2 **eligible** options exist for that shot (eligible = allowed for the shot's duration/spec and keyframe approved); with ties, label all tied options or none, but never label a single option.

---

## D6. E2E changes

| Spec | Change |
|---|---|
| [shot-review.spec.ts](../../tests/e2e/shot-review.spec.ts) | `openStoryboard()` (shared by all 6 cases) also opens Production |
| [generation-inputs.spec.ts](../../tests/e2e/generation-inputs.spec.ts) | Open Production once after approval |
| [local-pan-zoom.spec.ts](../../tests/e2e/local-pan-zoom.spec.ts) | Open Production once after approval |
| [story.spec.ts](../../tests/e2e/story.spec.ts) | **No stage change**: cases that keep editing Story after approval stay on Story |
| All | Scope shot-row locators to the Production region; stepper via `getByRole('button', …)` |
| [ui-navigation.spec.ts](../../tests/e2e/ui-navigation.spec.ts) | New cases below |

```ts
// tests/e2e/helpers.ts
import type { Page } from '@playwright/test';

export const production = (page: Page) => page.getByRole('region', { name: 'Production' });
export const story = (page: Page) => page.getByRole('region', { name: 'Story & Bible' });

export async function openProduction(page: Page) {
  await page.getByRole('button', { name: /Production/ }).click();
  await production(page).waitFor();
}
```

```ts
// usage
await openProduction(page);
await production(page).getByRole('button', { name: /Shot 2/i }).click();
```

New [ui-navigation.spec.ts](../../tests/e2e/ui-navigation.spec.ts) cases:

1. Direct open `/films/:id/storyboard#production` (story approved) shows the Production region.
2. Same URL, `page.reload()`, still Production.
3. `#production` with story not approved shows the lock banner, not the matrix.
4. `Go to Production →` appears after `Approve story` and navigates (hash becomes `#production`).
5. Dirty draft survives Story → Production → Story.
6. Selected shot survives a stage switch.
7. `Go to Keyframe` on shot N opens shot N's inspector even if shot M was selected.
8. Refresh race: start generate on shot A, select shot B, A's cell updates, B's does not change.
9. Matrix shows `LOCAL_PAN_ZOOM` as `$0.000000`; a provider without estimate shows `—`.

---

## D7. Time-box and fallback

- Budget: **2 hours** for the proper approach (D1 to D6).
- Run only the spec just edited for fast feedback; run all **6 suites** (including `ui-navigation.spec.ts`) before declaring done.
- Fallback trigger: after 2 hours, **more than 2 suites** are still red **because of the stage split** (not unrelated flakiness).
- Fallback behavior: previous proposal (render Production below Story after approval, `Inspect cut N` labels, collapse Story on `#production`), with `TODO(ui-04-followup)` at **both** the stacked render site and the label site.
- Record in the plan which path was taken and why.

---

## Implementation Plan Summary (Files)

1. **Contracts**: add `0`, `3500`, `120000` micros cases to [index.test.ts](../../packages/contracts/src/index.test.ts).
2. **Pure Production Logic & R1 Tests**: `clients/lib/production-stage.ts` (matrix filtering, exact `BigInt` cost estimate formatting via `formatMicros`, `LOCAL_PAN_ZOOM` `$0.000000` / `—` fallback, `Cheapest` eligibility gating, prev/next shot stepping) + `clients/scripts/production-stage.test.mjs` (`RED` $\rightarrow$ `GREEN`).
3. **Workspace Hook & Shell**: update [use-storyboard-state.ts](../../clients/components/storyboard/use-storyboard-state.ts) (`selection: { shotId, lens }`, per-shot `refreshShot` with monotonic `refreshTokens`, enriched `ShotMediaSummary` scoped to current `ShotRevision`) and [film-shell.tsx](../../clients/components/workstation/film-shell.tsx) (ensure stepper `4. Production` remains `role="button"` and handles `#production` cleanly).
4. **Stage Components**: add `clients/components/storyboard/production-stage.tsx` (`<section id="production" aria-label="Production">` with `Continuity | Keyframe | Video` matrix, filter pills, `Go to Keyframe`, side-by-side inspector, prev/next shot navigation, `LOCAL_PAN_ZOOM` `$0.000000` highlight, and `Media Generation & Review` sub-region) + update [story-stage.tsx](../../clients/components/storyboard/story-stage.tsx) (`<section aria-label="Story & Bible">`, `Go to Production →` CTA after `APPROVED`) + update [storyboard.tsx](../../clients/components/storyboard.tsx) (one stage mounted at a time, client-only `#production` hash sync).
5. **E2E**: add `tests/e2e/helpers.ts` and update `shot-review.spec.ts`, `generation-inputs.spec.ts`, `local-pan-zoom.spec.ts`, `story.spec.ts`, and `ui-navigation.spec.ts` (9 new cases).

## Acceptance criteria

1. All 6 E2E suites green.
2. Matrix shows `Continuity | Keyframe | Video`; locked Video cell shows the reason and a working **Go to Keyframe**.
3. `#production` works on direct open and reload.
4. Draft, selected shot and retry identity survive stage switches.
5. `LOCAL_PAN_ZOOM` shows `$0.000000`; unknown estimates show `—`; `formatMicros` tests cover `0`, `3500`, `120000`.
6. No `TODO(ui-04-followup)` unless the fallback was used.

## Execution Record

- Path taken: *(Pending implementation)*
