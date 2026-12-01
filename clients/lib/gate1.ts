import type { Finding, ShotSpec, StoryContent, StoryState, Storyboard } from '@nolen/contracts';

export type Gate1Status = 'APPROVED' | 'READY_TO_APPROVE' | 'NEEDS_PROGRESSION' | 'BLOCKED';

export interface Gate1ChecklistItem {
  id: string;
  label: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

export interface Gate1Result {
  historical: boolean;
  targetState: StoryState | null;
  status: Gate1Status;
  canApprove: boolean;
  blockingReasons: string[];
  blockingFindings: Finding[];
  waivedFindings: Finding[];
  warnings: Finding[];
  checklist: Gate1ChecklistItem[];
}

export type ContinuityRowStatus = 'MATCH' | 'INTENDED_TRANSITION' | 'WAIVED' | 'MISMATCH';

export interface ContinuityDiffRow {
  key: string;
  field: 'location' | 'lighting' | 'props' | 'wardrobe' | 'heldProps' | 'pose';
  label: string;
  previousValue: string;
  nextValue: string;
  status: ContinuityRowStatus;
  detail?: string;
}

export interface MediaSummaryLike {
  keyframeApproved: boolean;
  videoApproved: boolean;
}

export interface AffectedShotImpact {
  shotId?: string;
  label: string;
  reasons: string[];
  hasApprovedMedia: boolean;
}

export interface ReorderedShotImpact {
  shotId: string;
  fromLabel: string;
  toLabel: string;
}

export interface EditImpactResult {
  hasChanges: boolean;
  willForkApprovedRevision: boolean;
  affectedShots: AffectedShotImpact[];
  removedShots: AffectedShotImpact[];
  reorderedShots: ReorderedShotImpact[];
  unaffectedCount: number;
  approvedMediaAffectedCount: number;
}

type StoryShot = StoryContent['scenes'][number]['shots'][number];
type StoryBible = StoryContent['storyBible'];

function canonicalString(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalString).join(',')}]`;
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b, 'en'));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalString(v)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/** Computes Gate 1 readiness, surfacing WARNING findings without blocking approval (UI-AT-05). */
export function computeGate1(input: {
  board: Storyboard | null;
  dirty: boolean;
  totalDurationSeconds: number;
}): Gate1Result {
  const { board, dirty, totalDurationSeconds } = input;
  const historical = Boolean(board?.active && board.revision && board.revision.id !== board.active.id);
  const targetRevision = historical ? (board?.revision ?? null) : (board?.active ?? null);
  const targetState = targetRevision?.state ?? null;

  const validation = board?.validation ?? null;
  const rulesetCurrent = Boolean(
    board && validation && validation.ruleSetVersion === board.currentRuleSetVersion,
  );
  const waivedSet = new Set((board?.waivers ?? []).map(w => w.findingFingerprint));

  const findings = validation?.findings ?? [];
  const waivedFindings = findings.filter(
    f => f.severity === 'ERROR' && f.waivable && waivedSet.has(f.fingerprint),
  );
  const blockingFindings = findings.filter(
    f => f.severity === 'ERROR' && !(f.waivable && waivedSet.has(f.fingerprint)),
  );
  const warnings = findings.filter(f => f.severity === 'WARNING');

  const blockingReasons: string[] = [];
  if (historical) {
    blockingReasons.push('Viewing historical revision; return to the active revision to make changes or approve.');
  }
  if (!targetRevision) {
    blockingReasons.push('Save a story revision before starting Gate 1 review.');
  }
  if (dirty) {
    blockingReasons.push('Save unsaved local edits as a new revision before validating or approving.');
  }
  if (totalDurationSeconds < 30 || totalDurationSeconds > 60) {
    blockingReasons.push(`Total duration ${totalDurationSeconds}s must be 30–60s.`);
  }
  if (targetRevision && !rulesetCurrent) {
    blockingReasons.push(
      validation
        ? `Validation uses ${validation.ruleSetVersion}; current ruleset requires ${board?.currentRuleSetVersion ?? 'latest'}.`
        : 'Run Validate story before approving.',
    );
  }
  if (blockingFindings.length > 0) {
    blockingReasons.push(`${blockingFindings.length} blocking continuity/structural finding(s) must be resolved or waived.`);
  }

  const checklist: Gate1ChecklistItem[] = [
    {
      id: 'revision',
      label: 'Saved Revision',
      status: !targetRevision || historical || dirty ? 'fail' : 'pass',
      detail: historical
        ? 'Historical view (read-only)'
        : dirty
          ? 'Unsaved edits pending'
          : targetRevision
            ? `Rev ${targetRevision.revisionNo} (${targetRevision.state})`
            : 'No saved revision',
    },
    {
      id: 'duration',
      label: 'Duration (30–60s)',
      status:
        totalDurationSeconds < 30 || totalDurationSeconds > 60
          ? 'fail'
          : warnings.some(w => w.code === 'TARGET_DURATION')
            ? 'warn'
            : 'pass',
      detail: `${totalDurationSeconds}s`,
    },
    {
      id: 'ruleset',
      label: 'Validation Ruleset',
      status: targetRevision && rulesetCurrent ? 'pass' : 'fail',
      detail: validation ? validation.ruleSetVersion : 'Not validated',
    },
    {
      id: 'errors',
      label: 'Blocking Errors',
      status: blockingFindings.length > 0 ? 'fail' : 'pass',
      detail:
        blockingFindings.length > 0
          ? `${blockingFindings.length} unresolved`
          : waivedFindings.length > 0
            ? `0 (${waivedFindings.length} waived)`
            : '0',
    },
    {
      id: 'warnings',
      label: 'Warnings (Non-blocking)',
      status: warnings.length > 0 ? 'warn' : 'pass',
      detail: `${warnings.length}`,
    },
  ];

  let status: Gate1Status;
  if (!historical && targetState === 'APPROVED' && blockingReasons.length === 0) {
    status = 'APPROVED';
  } else if (blockingReasons.length > 0) {
    status = 'BLOCKED';
  } else if (targetState === 'IN_REVIEW') {
    status = 'READY_TO_APPROVE';
  } else {
    status = 'NEEDS_PROGRESSION';
  }

  const canApprove = !historical && targetState === 'IN_REVIEW' && blockingReasons.length === 0;

  return {
    historical,
    targetState,
    status,
    canApprove,
    blockingReasons,
    blockingFindings,
    waivedFindings,
    warnings,
    checklist,
  };
}

function lookupName(items: Array<{ id: string; name: string }>, id: string): string {
  return items.find(x => x.id === id)?.name ?? id;
}

function formatProps(bible: StoryBible, propIds: string[]): string {
  if (propIds.length === 0) return 'None';
  return [...propIds]
    .sort()
    .map(id => lookupName(bible.props, id))
    .join(', ');
}

/**
 * Computes N-1 end -> N start continuity comparison rows, preserving server rules for
 * unambiguous `intendedTransitions` and `!dirty` waivers (`servers/src/stories/domain.ts:93-117`).
 */
export function computeContinuityDiff(
  prevShot: StoryShot | null,
  currShot: StoryShot,
  bible: StoryBible,
  waivers: Storyboard['waivers'],
  flatShotIndex: number,
  dirty: boolean,
  validationFindings: Finding[] = [],
): ContinuityDiffRow[] {
  if (!prevShot) return [];

  const prev = prevShot.spec.continuity.end;
  const next = currShot.spec.continuity.start;

  type Candidate = {
    key: string;
    field: ContinuityDiffRow['field'];
    label: string;
    prevRaw: unknown;
    nextRaw: unknown;
    prevDisplay: string;
    nextDisplay: string;
    suffix: string;
  };

  const candidates: Candidate[] = [
    {
      key: 'location',
      field: 'location',
      label: 'Location',
      prevRaw: prev.locationId,
      nextRaw: next.locationId,
      prevDisplay: lookupName(bible.locations, prev.locationId),
      nextDisplay: lookupName(bible.locations, next.locationId),
      suffix: '',
    },
    {
      key: 'lighting',
      field: 'lighting',
      label: 'Lighting',
      prevRaw: prev.lighting,
      nextRaw: next.lighting,
      prevDisplay: prev.lighting || '—',
      nextDisplay: next.lighting || '—',
      suffix: '',
    },
    {
      key: 'props',
      field: 'props',
      label: 'Scene Props',
      prevRaw: [...prev.propIds].sort(),
      nextRaw: [...next.propIds].sort(),
      prevDisplay: formatProps(bible, prev.propIds),
      nextDisplay: formatProps(bible, next.propIds),
      suffix: '',
    },
  ];

  for (const before of prev.characterStates) {
    const after = next.characterStates.find(c => c.characterId === before.characterId);
    if (!after) continue;
    const charName = lookupName(bible.characters, before.characterId);
    candidates.push(
      {
        key: `wardrobe:${before.characterId}`,
        field: 'wardrobe',
        label: `${charName} · Wardrobe`,
        prevRaw: before.wardrobeId,
        nextRaw: after.wardrobeId,
        prevDisplay: lookupName(bible.wardrobes, before.wardrobeId),
        nextDisplay: lookupName(bible.wardrobes, after.wardrobeId),
        suffix: `.${before.characterId}`,
      },
      {
        key: `heldProps:${before.characterId}`,
        field: 'heldProps',
        label: `${charName} · Held Props`,
        prevRaw: [...before.heldPropIds].sort(),
        nextRaw: [...after.heldPropIds].sort(),
        prevDisplay: formatProps(bible, before.heldPropIds),
        nextDisplay: formatProps(bible, after.heldPropIds),
        suffix: `.${before.characterId}`,
      },
      {
        key: `pose:${before.characterId}`,
        field: 'pose',
        label: `${charName} · Pose`,
        prevRaw: before.pose,
        nextRaw: after.pose,
        prevDisplay: before.pose || '—',
        nextDisplay: after.pose || '—',
        suffix: `.${before.characterId}`,
      },
    );
  }

  const mismatchedFields = candidates.filter(c => canonicalString(c.prevRaw) !== canonicalString(c.nextRaw));
  const waivedSet = dirty ? new Set<string>() : new Set(waivers.map(w => w.findingFingerprint));

  return candidates.map(c => {
    const isMatch = canonicalString(c.prevRaw) === canonicalString(c.nextRaw);
    if (isMatch) {
      return {
        key: c.key,
        field: c.field,
        label: c.label,
        previousValue: c.prevDisplay,
        nextValue: c.nextDisplay,
        status: 'MATCH',
      };
    }

    const unambiguous = mismatchedFields.filter(m => m.field === c.field).length === 1;
    const transition = unambiguous ? currShot.spec.intendedTransitions.find(t => t.field === c.field) : undefined;
    if (transition) {
      return {
        key: c.key,
        field: c.field,
        label: c.label,
        previousValue: c.prevDisplay,
        nextValue: c.nextDisplay,
        status: 'INTENDED_TRANSITION',
        detail: transition.reason || 'Intentional transition declared',
      };
    }

    if (!dirty) {
      const expectedPath = `shots.${flatShotIndex}.continuity.${c.field}${c.suffix}`;
      const matchedFinding = validationFindings.find(f => f.path === expectedPath && f.waivable && waivedSet.has(f.fingerprint));
      if (matchedFinding) {
        return {
          key: c.key,
          field: c.field,
          label: c.label,
          previousValue: c.prevDisplay,
          nextValue: c.nextDisplay,
          status: 'WAIVED',
          detail: 'Waived by producer',
        };
      }
    }

    return {
      key: c.key,
      field: c.field,
      label: c.label,
      previousValue: c.prevDisplay,
      nextValue: c.nextDisplay,
      status: 'MISMATCH',
      detail: !unambiguous && currShot.spec.intendedTransitions.some(t => t.field === c.field)
        ? 'Ambiguous multi-character mismatch cannot use a single field transition'
        : undefined,
    };
  });
}

/**
 * Selectively copies only `MISMATCH` fields from Shot N-1's end state into Shot N's start state,
 * preserving `INTENDED_TRANSITION` and `WAIVED` fields as well as `subjectIds`.
 * When `location` is synced, updates `spec.locationId`, `start.locationId`, and `end.locationId`
 * together to uphold `spec.locationId === start.locationId === end.locationId`.
 */
export function syncStartFromPreviousEnd(
  prevShot: StoryShot,
  currShot: StoryShot,
  diffRows: ContinuityDiffRow[],
): ShotSpec {
  const prevEnd = prevShot.spec.continuity.end;
  const nextSpec = structuredClone(currShot.spec);
  const mismatchKeys = new Set(diffRows.filter(r => r.status === 'MISMATCH').map(r => r.key));

  if (mismatchKeys.has('location')) {
    nextSpec.locationId = prevEnd.locationId;
    nextSpec.continuity.start.locationId = prevEnd.locationId;
    nextSpec.continuity.end.locationId = prevEnd.locationId;
  }
  if (mismatchKeys.has('lighting')) {
    nextSpec.continuity.start.lighting = prevEnd.lighting;
  }
  if (mismatchKeys.has('props')) {
    nextSpec.continuity.start.propIds = [...prevEnd.propIds];
  }

  nextSpec.continuity.start.characterStates = nextSpec.continuity.start.characterStates.map(cs => {
    const prevCs = prevEnd.characterStates.find(p => p.characterId === cs.characterId);
    if (!prevCs) return cs;
    return {
      characterId: cs.characterId,
      wardrobeId: mismatchKeys.has(`wardrobe:${cs.characterId}`) ? prevCs.wardrobeId : cs.wardrobeId,
      pose: mismatchKeys.has(`pose:${cs.characterId}`) ? prevCs.pose : cs.pose,
      heldPropIds: mismatchKeys.has(`heldProps:${cs.characterId}`) ? [...prevCs.heldPropIds] : [...cs.heldPropIds],
    };
  });

  return nextSpec;
}

function normalizeBibleDef(def: {
  id: string;
  name: string;
  description: string;
  hero?: boolean;
  referenceAssetIds?: string[];
}) {
  if (!def.referenceAssetIds || def.referenceAssetIds.length === 0) {
    const rest = { ...def };
    delete rest.referenceAssetIds;
    return rest;
  }
  return { ...def, referenceAssetIds: [...new Set(def.referenceAssetIds)].sort() };
}

function shotDependencySignature(spec: ShotSpec, content: StoryContent): string {
  const states = [spec.continuity.start, spec.continuity.end];
  const characterIds = new Set([...spec.subjectIds, ...states.flatMap(s => s.characterStates.map(c => c.characterId))]);
  const wardrobeIds = new Set(states.flatMap(s => s.characterStates.map(c => c.wardrobeId)));
  const propIds = new Set(states.flatMap(s => [...s.propIds, ...s.characterStates.flatMap(c => c.heldPropIds)]));
  const locationIds = new Set([spec.locationId, ...states.map(s => s.locationId)]);
  const b = content.storyBible;

  return canonicalString({
    spec,
    bindings: {
      characters: b.characters.filter(x => characterIds.has(x.id)).map(normalizeBibleDef),
      wardrobes: b.wardrobes.filter(x => wardrobeIds.has(x.id)).map(normalizeBibleDef),
      props: b.props.filter(x => propIds.has(x.id)).map(normalizeBibleDef),
      locations: b.locations.filter(x => locationIds.has(x.id)).map(normalizeBibleDef),
      styleRefs: b.styleRefs.filter(x => x.id === spec.styleRefId).map(normalizeBibleDef),
    },
  });
}

/** Computes which shots, deletions, reorderings & approved assets are impacted by unsaved draft changes. */
export function computeEditImpact(
  savedContent: StoryContent | null,
  draftContent: StoryContent | null,
  activeState: StoryState | null,
  shotMediaMap: Record<string, MediaSummaryLike>,
): EditImpactResult {
  if (!savedContent || !draftContent) {
    return {
      hasChanges: false,
      willForkApprovedRevision: false,
      affectedShots: [],
      removedShots: [],
      reorderedShots: [],
      unaffectedCount: 0,
      approvedMediaAffectedCount: 0,
    };
  }

  const savedShots = new Map<
    string,
    { sceneIndex: number; label: string; spec: ShotSpec; signature: string }
  >();
  const savedOrderedEntries: Array<{ id: string; sceneIndex: number; label: string }> = [];

  savedContent.scenes.forEach((scene, si) => {
    scene.shots.forEach((shot, qi) => {
      if (!shot.id) return;
      const label = `Scene ${si + 1} · Shot ${qi + 1}`;
      savedShots.set(shot.id, {
        sceneIndex: si,
        label,
        spec: shot.spec,
        signature: shotDependencySignature(shot.spec, savedContent),
      });
      savedOrderedEntries.push({ id: shot.id, sceneIndex: si, label });
    });
  });

  const draftShotIds = new Set<string>();
  const draftSurvivingEntries: Array<{ id: string; sceneIndex: number; label: string }> = [];
  const affectedShots: AffectedShotImpact[] = [];
  let unaffectedCount = 0;

  draftContent.scenes.forEach((scene, si) => {
    scene.shots.forEach((shot, qi) => {
      const label = `Scene ${si + 1} · Shot ${qi + 1}`;
      const media = shot.id ? shotMediaMap[shot.id] : undefined;
      const hasApprovedMedia = Boolean(media?.keyframeApproved || media?.videoApproved);

      if (!shot.id || !savedShots.has(shot.id)) {
        affectedShots.push({
          shotId: shot.id,
          label,
          reasons: ['New shot'],
          hasApprovedMedia: false,
        });
        return;
      }

      draftShotIds.add(shot.id);
      draftSurvivingEntries.push({ id: shot.id, sceneIndex: si, label });

      const prior = savedShots.get(shot.id)!;
      const nextSig = shotDependencySignature(shot.spec, draftContent);
      if (nextSig === prior.signature) {
        unaffectedCount += 1;
        return;
      }

      const reasons: string[] = [];
      if (canonicalString(shot.spec) !== canonicalString(prior.spec)) {
        reasons.push('Shot spec modified');
      } else {
        reasons.push('Referenced Story Bible entry modified');
      }

      affectedShots.push({
        shotId: shot.id,
        label,
        reasons,
        hasApprovedMedia,
      });
    });
  });

  const removedShots: AffectedShotImpact[] = [];
  for (const [shotId, prior] of savedShots.entries()) {
    if (!draftShotIds.has(shotId)) {
      const media = shotMediaMap[shotId];
      removedShots.push({
        shotId,
        label: prior.label,
        reasons: ['Removed from revision'],
        hasApprovedMedia: Boolean(media?.keyframeApproved || media?.videoApproved),
      });
    }
  }

  const survivingSavedOrder = savedOrderedEntries.filter(entry => draftShotIds.has(entry.id));
  const savedSurvivingIndexById = new Map<string, number>();
  survivingSavedOrder.forEach((entry, idx) => savedSurvivingIndexById.set(entry.id, idx));

  const reorderedShots: ReorderedShotImpact[] = [];
  draftSurvivingEntries.forEach((entry, draftIdx) => {
    const prior = savedShots.get(entry.id)!;
    const savedSurvivingIdx = savedSurvivingIndexById.get(entry.id);
    if (savedSurvivingIdx !== draftIdx || prior.sceneIndex !== entry.sceneIndex) {
      reorderedShots.push({
        shotId: entry.id,
        fromLabel: prior.label,
        toLabel: entry.label,
      });
    }
  });

  const structuralChanged =
    canonicalString(savedContent.script) !== canonicalString(draftContent.script) ||
    canonicalString(savedContent.storyBible.narrative) !== canonicalString(draftContent.storyBible.narrative) ||
    savedContent.scenes.length !== draftContent.scenes.length ||
    canonicalString(savedContent.scenes.map(s => s.title)) !== canonicalString(draftContent.scenes.map(s => s.title));

  return {
    hasChanges:
      affectedShots.length > 0 ||
      removedShots.length > 0 ||
      reorderedShots.length > 0 ||
      structuralChanged,
    willForkApprovedRevision: activeState === 'APPROVED',
    affectedShots,
    removedShots,
    reorderedShots,
    unaffectedCount,
    approvedMediaAffectedCount:
      affectedShots.filter(s => s.hasApprovedMedia).length +
      removedShots.filter(s => s.hasApprovedMedia).length,
  };
}
