import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeContinuityDiff,
  computeEditImpact,
  computeGate1,
  resolveGateFindingTargets,
  buildStoryShotUsage,
  syncStartFromPreviousEnd,
} from '../lib/gate1.ts';

test('Gate finding targets follow saved shot identity across scenes and never use dirty indexes', () => {
  const saved = makeStory();
  saved.scenes.push({ ...saved.scenes[0], clientRef: 'scene-2', shots: saved.scenes[0].shots.splice(1) });
  const finding = { code: 'WARDROBE_PROP', path: 'shots.1.continuity.heldProps.hero', message: '' };
  assert.deepEqual(resolveGateFindingTargets(finding, saved, saved, false), {
    shot: { scene: 1, shot: 0, number: 2 }, entity: { group: 'characters', id: 'hero' },
  });
  const reordered = structuredClone(saved);
  reordered.scenes.reverse();
  assert.deepEqual(resolveGateFindingTargets(finding, saved, reordered, true), {});
  assert.deepEqual(resolveGateFindingTargets(finding, saved, reordered, false).shot, { scene: 0, shot: 0, number: 1 });
  assert.deepEqual(resolveGateFindingTargets({ code: 'DURATION_RANGE', path: 'duration', message: '' }, saved, saved, false), {});
  assert.deepEqual(resolveGateFindingTargets({ code: 'REFERENCE', path: 'storyBible.locations.hall', message: '' }, saved, saved, false), {
    entity: { group: 'locations', id: 'hall' },
  });
  assert.deepEqual(resolveGateFindingTargets({ code: 'SCHEMA_VALID', path: 'storyBible', message: 'shots.1.start: unknown wardrobes/missing' }, saved, saved, false), {
    shot: { scene: 1, shot: 0, number: 2 },
  });
  const removed = structuredClone(saved);
  removed.scenes.pop();
  assert.deepEqual(resolveGateFindingTargets(finding, saved, removed, false), {});
});

test('shared reference usage deduplicates roles and includes the end-state held prop', () => {
  const content = makeStory();
  content.storyBible.characters[0].referenceAssetIds = ['shared'];
  content.storyBible.styleRefs[0].referenceAssetIds = ['shared'];
  content.storyBible.props.push({ id: 'letter', referenceAssetIds: ['held'] });
  content.scenes[0].shots[1].spec.continuity.end.characterStates[0].heldPropIds = ['letter'];
  const usage = buildStoryShotUsage(content);
  assert.deepEqual(usage.references.get('shared').map(shot => shot.number), [1, 2]);
  assert.deepEqual(usage.references.get('held').map(shot => shot.number), [2]);
  assert.deepEqual(usage.entities.get('props:letter').map(shot => shot.number), [2]);
  assert.equal(usage.references.has('unbound'), false);
  for (const entry of Object.values(content.storyBible).filter(Array.isArray).flat()) delete entry.referenceAssetIds;
  assert.equal(buildStoryShotUsage(content).references.size, 0);
});

function makeStory() {
  const state = {
    locationId: 'room',
    lighting: 'Warm evening',
    propIds: ['lamp'],
    characterStates: [{ characterId: 'hero', wardrobeId: 'coat', pose: 'Standing', heldPropIds: [] }],
  };
  return {
    script: 'The Last Light',
    storyBible: {
      schemaVersion: '2',
      narrative: 'Quiet realism',
      characters: [{ id: 'hero', name: 'Hero', description: 'Lead', referenceAssetIds: [] }],
      wardrobes: [
        { id: 'coat', name: 'Coat', description: 'Brown coat', referenceAssetIds: [] },
        { id: 'jacket', name: 'Jacket', description: 'Denim jacket', referenceAssetIds: [] },
      ],
      props: [{ id: 'lamp', name: 'Lamp', description: 'Desk lamp', hero: true, referenceAssetIds: [] }],
      locations: [
        { id: 'room', name: 'Room', description: 'Studio', referenceAssetIds: [] },
        { id: 'hall', name: 'Hall', description: 'Corridor', referenceAssetIds: [] },
      ],
      styleRefs: [{ id: 'cinema', name: 'Cinema', description: 'Warm film', referenceAssetIds: [] }],
    },
    scenes: [
      {
        id: 'sc-1',
        clientRef: 'scene-1',
        title: 'Scene 1',
        shots: [
          {
            id: 'sh-1',
            clientRef: 'shot-1',
            spec: {
              schemaVersion: '2',
              shotType: 'ESTABLISHING',
              durationSeconds: 15,
              prompt: 'Shot 1 prompt',
              negativePrompt: '',
              camera: { angle: 'EYE_LEVEL', framing: 'Wide', movement: 'Static' },
              styleRefId: 'cinema',
              subjectIds: ['hero'],
              locationId: 'room',
              continuity: { start: structuredClone(state), end: structuredClone(state) },
              intendedTransitions: [],
              keyframeOverride: null,
            },
          },
          {
            id: 'sh-2',
            clientRef: 'shot-2',
            spec: {
              schemaVersion: '2',
              shotType: 'CHARACTER',
              durationSeconds: 15,
              prompt: 'Shot 2 prompt',
              negativePrompt: '',
              camera: { angle: 'MEDIUM', framing: 'Medium', movement: 'Static' },
              styleRefId: 'cinema',
              subjectIds: ['hero'],
              locationId: 'room',
              continuity: { start: structuredClone(state), end: structuredClone(state) },
              intendedTransitions: [],
              keyframeOverride: null,
            },
          },
        ],
      },
    ],
  };
}

function makeBoard(overrides = {}) {
  const content = makeStory();
  const snap = {
    id: 'rev-1',
    parentId: null,
    revisionNo: 1,
    state: 'IN_REVIEW',
    stateVersion: 2,
    contentHash: 'h1',
    content,
    shotRevisions: {
      'sh-1': {
        id: 'sr-1',
        dependencyHash: 'd1',
        policy: {
          systemRecommendation: 'REQUIRED',
          effectiveRequirement: 'REQUIRED',
          riskFlags: ['CHARACTER_IDENTITY'],
          ruleSetVersion: 'story-approval-2',
        },
      },
      'sh-2': {
        id: 'sr-2',
        dependencyHash: 'd2',
        policy: {
          systemRecommendation: 'REQUIRED',
          effectiveRequirement: 'REQUIRED',
          riskFlags: ['CHARACTER_IDENTITY'],
          ruleSetVersion: 'story-approval-2',
        },
      },
    },
  };
  return {
    active: snap,
    revision: snap,
    history: [{ id: 'rev-1', revisionNo: 1, state: 'IN_REVIEW' }],
    currentRuleSetVersion: 'story-approval-2',
    validation: {
      id: 'val-1',
      context: 'STORY_APPROVAL',
      dependencyHash: 'vh-1',
      ruleSetVersion: 'story-approval-2',
      findings: [],
    },
    waivers: [],
    approval: null,
    ...overrides,
  };
}

test('computeGate1 blocks on dirty draft, duration out of range, historical view, and unwaived ERROR (UI-AT-05)', () => {
  const dirtyRes = computeGate1({ board: makeBoard(), dirty: true, totalDurationSeconds: 30 });
  assert.equal(dirtyRes.canApprove, false);
  assert.ok(dirtyRes.blockingReasons.some(r => /Save/i.test(r)));

  const shortRes = computeGate1({ board: makeBoard(), dirty: false, totalDurationSeconds: 20 });
  assert.equal(shortRes.canApprove, false);
  assert.ok(shortRes.blockingReasons.some(r => /30–60s/.test(r)));

  const active = makeBoard().active;
  const historicalBoard = makeBoard({
    active: { ...active, id: 'rev-2', revisionNo: 2, state: 'IN_REVIEW' },
    revision: { ...active, id: 'rev-1', revisionNo: 1, state: 'APPROVED' },
  });
  const histRes = computeGate1({ board: historicalBoard, dirty: false, totalDurationSeconds: 30 });
  assert.equal(histRes.historical, true);
  assert.equal(histRes.canApprove, false);

  const errorFinding = {
    fingerprint: 'a'.repeat(64),
    code: 'WARDROBE_PROP',
    severity: 'ERROR',
    path: 'shots.1.continuity.wardrobe.hero',
    message: 'wardrobe differs across shot 1 -> 2.hero',
    waivable: true,
  };
  const errRes = computeGate1({
    board: makeBoard({
      validation: {
        id: 'val-1',
        context: 'STORY_APPROVAL',
        dependencyHash: 'vh-1',
        ruleSetVersion: 'story-approval-2',
        findings: [errorFinding],
      },
    }),
    dirty: false,
    totalDurationSeconds: 30,
  });
  assert.equal(errRes.canApprove, false);
  assert.equal(errRes.blockingFindings.length, 1);

  const waivedRes = computeGate1({
    board: makeBoard({
      validation: {
        id: 'val-1',
        context: 'STORY_APPROVAL',
        dependencyHash: 'vh-1',
        ruleSetVersion: 'story-approval-2',
        findings: [errorFinding],
      },
      waivers: [{ id: 'w-1', findingFingerprint: errorFinding.fingerprint, reason: 'Intentional' }],
    }),
    dirty: false,
    totalDurationSeconds: 30,
  });
  assert.equal(waivedRes.canApprove, true);
  assert.equal(waivedRes.waivedFindings.length, 1);
});

test('computeGate1 surfaces WARNING findings without blocking approval (UI-AT-05)', () => {
  const warnFinding = {
    fingerprint: 'b'.repeat(64),
    code: 'TARGET_DURATION',
    severity: 'WARNING',
    path: 'duration',
    message: 'Total 30s differs from target 45s',
    waivable: false,
  };
  const res = computeGate1({
    board: makeBoard({
      validation: {
        id: 'val-1',
        context: 'STORY_APPROVAL',
        dependencyHash: 'vh-1',
        ruleSetVersion: 'story-approval-2',
        findings: [warnFinding],
      },
    }),
    dirty: false,
    totalDurationSeconds: 30,
  });
  assert.equal(res.status, 'READY_TO_APPROVE');
  assert.equal(res.canApprove, true);
  assert.equal(res.blockingReasons.length, 0);
  assert.equal(res.warnings.length, 1);
});

test('computeContinuityDiff handles unambiguous intendedTransitions and !dirty waivers', () => {
  const story = makeStory();
  const prevShot = story.scenes[0].shots[0];
  const currShot = story.scenes[0].shots[1];
  currShot.spec.continuity.start.characterStates[0].wardrobeId = 'jacket';
  currShot.spec.intendedTransitions = [{ field: 'wardrobe', reason: 'Changed into jacket' }];

  const intendedRows = computeContinuityDiff(prevShot, currShot, story.storyBible, [], 1, false);
  const wardrobeRow = intendedRows.find(r => r.field === 'wardrobe');
  assert.equal(wardrobeRow?.status, 'INTENDED_TRANSITION');

  // Adding a second character wardrobe mismatch makes 'wardrobe' ambiguous -> MISMATCH even with intendedTransitions
  story.storyBible.characters.push({ id: 'side', name: 'Side', description: 'Ally', referenceAssetIds: [] });
  prevShot.spec.subjectIds.push('side');
  currShot.spec.subjectIds.push('side');
  prevShot.spec.continuity.end.characterStates.push({ characterId: 'side', wardrobeId: 'coat', pose: 'Standing', heldPropIds: [] });
  currShot.spec.continuity.start.characterStates.push({ characterId: 'side', wardrobeId: 'jacket', pose: 'Standing', heldPropIds: [] });

  const ambiguousRows = computeContinuityDiff(prevShot, currShot, story.storyBible, [], 1, false);
  assert.equal(ambiguousRows.filter(r => r.field === 'wardrobe' && r.status === 'MISMATCH').length, 2);
});

test('syncStartFromPreviousEnd preserves location and subjectIds invariants', () => {
  const story = makeStory();
  const prevShot = story.scenes[0].shots[0];
  const currShot = story.scenes[0].shots[1];
  prevShot.spec.locationId = 'hall';
  prevShot.spec.continuity.end.locationId = 'hall';
  prevShot.spec.continuity.end.lighting = 'Moonlight';
  prevShot.spec.continuity.end.propIds = [];
  prevShot.spec.continuity.end.characterStates[0].wardrobeId = 'jacket';
  // Extra character in prevShot who is NOT in currShot.subjectIds must NOT be injected into currShot
  prevShot.spec.continuity.end.characterStates.push({
    characterId: 'ghost',
    wardrobeId: 'coat',
    pose: 'Sitting',
    heldPropIds: [],
  });

  const synced = syncStartFromPreviousEnd(prevShot, currShot, computeContinuityDiff(prevShot, currShot, story.storyBible, [], 1, false));
  assert.equal(synced.locationId, 'hall');
  assert.equal(synced.continuity.start.locationId, 'hall');
  assert.equal(synced.continuity.end.locationId, 'hall');
  assert.equal(synced.continuity.start.lighting, 'Moonlight');
  assert.deepEqual(synced.continuity.start.propIds, []);
  assert.equal(synced.continuity.start.characterStates.length, 1);
  assert.equal(synced.continuity.start.characterStates[0].characterId, 'hero');
  assert.equal(synced.continuity.start.characterStates[0].wardrobeId, 'jacket');
});

test('syncStartFromPreviousEnd syncs only MISMATCH fields and preserves INTENDED_TRANSITION and WAIVED fields', () => {
  const story = makeStory();
  const prevShot = story.scenes[0].shots[0];
  const currShot = story.scenes[0].shots[1];

  // Location is INTENDED_TRANSITION (room -> hall); wardrobe is WAIVED; lighting is MISMATCH
  currShot.spec.locationId = 'hall';
  currShot.spec.continuity.start.locationId = 'hall';
  currShot.spec.continuity.end.locationId = 'hall';
  currShot.spec.intendedTransitions = [{ field: 'location', reason: 'Entered hallway' }];
  currShot.spec.continuity.start.characterStates[0].wardrobeId = 'jacket';
  currShot.spec.continuity.start.lighting = 'Harsh fluorescent';

  const wardrobeFinding = {
    fingerprint: 'c'.repeat(64),
    code: 'WARDROBE_PROP',
    severity: 'ERROR',
    path: 'shots.1.continuity.wardrobe.hero',
    message: 'wardrobe differs across shot 1 -> 2.hero',
    waivable: true,
  };
  const waivers = [{ id: 'w-1', findingFingerprint: wardrobeFinding.fingerprint, reason: 'Accepted' }];
  const diffRows = computeContinuityDiff(prevShot, currShot, story.storyBible, waivers, 1, false, [wardrobeFinding]);

  const synced = syncStartFromPreviousEnd(prevShot, currShot, diffRows);
  assert.equal(synced.locationId, 'hall');
  assert.equal(synced.continuity.start.locationId, 'hall');
  assert.equal(synced.continuity.end.locationId, 'hall');
  assert.equal(synced.continuity.start.characterStates[0].wardrobeId, 'jacket');
  assert.equal(synced.continuity.start.lighting, 'Warm evening');
});

test('computeEditImpact isolates affected shots and counts approved media at risk', () => {
  const saved = makeStory();
  const draft = makeStory();
  draft.scenes[0].shots[1].spec.prompt = 'Revised Shot 2 prompt';

  const impact = computeEditImpact(saved, draft, 'APPROVED', {
    'sh-1': { keyframeApproved: true, keyframePending: false, videoApproved: true, videoPending: false, attemptsCount: 2 },
    'sh-2': { keyframeApproved: true, keyframePending: false, videoApproved: false, videoPending: false, attemptsCount: 1 },
  });
  assert.equal(impact.hasChanges, true);
  assert.equal(impact.willForkApprovedRevision, true);
  assert.equal(impact.affectedShots.length, 1);
  assert.equal(impact.affectedShots[0].shotId, 'sh-2');
  assert.equal(impact.unaffectedCount, 1);
  assert.equal(impact.approvedMediaAffectedCount, 1);
});

test('computeEditImpact detects removed shots (with approved media) and shot reordering while preserving ShotRevision reuse count', () => {
  const saved = makeStory();
  const media = {
    'sh-1': { keyframeApproved: true, keyframePending: false, videoApproved: true, videoPending: false, attemptsCount: 2 },
    'sh-2': { keyframeApproved: true, keyframePending: false, videoApproved: true, videoPending: false, attemptsCount: 1 },
  };

  const deletedDraft = makeStory();
  deletedDraft.scenes[0].shots.splice(1, 1);
  const deleteImpact = computeEditImpact(saved, deletedDraft, 'APPROVED', media);
  assert.equal(deleteImpact.hasChanges, true);
  assert.equal(deleteImpact.willForkApprovedRevision, true);
  assert.equal(deleteImpact.removedShots.length, 1);
  assert.equal(deleteImpact.removedShots[0].shotId, 'sh-2');
  assert.equal(deleteImpact.removedShots[0].hasApprovedMedia, true);
  assert.equal(deleteImpact.approvedMediaAffectedCount, 1);
  assert.equal(deleteImpact.reorderedShots.length, 0);

  const reorderedDraft = makeStory();
  reorderedDraft.scenes[0].shots = [reorderedDraft.scenes[0].shots[1], reorderedDraft.scenes[0].shots[0]];
  const reorderImpact = computeEditImpact(saved, reorderedDraft, 'APPROVED', media);
  assert.equal(reorderImpact.hasChanges, true);
  assert.equal(reorderImpact.willForkApprovedRevision, true);
  assert.equal(reorderImpact.affectedShots.length, 0);
  assert.equal(reorderImpact.unaffectedCount, 2);
  assert.equal(reorderImpact.reorderedShots.length, 2);
});
