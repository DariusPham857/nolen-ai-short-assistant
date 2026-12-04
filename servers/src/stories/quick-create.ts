import {
  QUICK_CREATE_DEFAULT_MODEL, QUICK_CREATE_MODELS, proposalToStoryContentV2,
  quickCreateProposalSchema, quickCreateRequestSchema, type QuickCreateResponse,
} from '@nolen/contracts';
import { ApiFailure } from '../http/errors.js';
import { referenceErrors, validate } from './domain.js';
import {
  fetchGeminiProposal, requireFreePlannerKey, STORY_PROPOSAL_V2_JSON_SCHEMA,
} from './free-planner.js';

const proposalJsonSchema = {
  type: 'object',
  required: ['title', 'brief', 'audience', 'visualStyle', 'durationTargetSeconds', 'story'],
  properties: {
    title: { type: 'string' },
    brief: { type: 'string' },
    audience: { type: 'string' },
    visualStyle: { type: 'string' },
    durationTargetSeconds: { type: 'integer', minimum: 30, maximum: 60 },
    story: STORY_PROPOSAL_V2_JSON_SCHEMA,
  },
};

/** Model options are limited by the built-in registry and the operator's verified allowlist. */
export function quickCreateModels() {
  const configured = process.env.GEMINI_QUICK_CREATE_MODELS?.trim();
  const enabled = configured ? configured.split(',').map(model => model.trim()) : [QUICK_CREATE_DEFAULT_MODEL];
  const ready = process.env.GEMINI_NO_BILLING_ATTESTED === 'true' && Boolean(process.env.GEMINI_API_KEY?.trim());
  return {
    defaultModel: QUICK_CREATE_DEFAULT_MODEL,
    models: QUICK_CREATE_MODELS.map(id => ({ id, enabled: ready && enabled.includes(id) })),
  };
}

/** Return a complete standalone proposal without creating or querying any film data. */
export async function planQuickCreate(input: ReturnType<typeof quickCreateRequestSchema.parse>): Promise<QuickCreateResponse> {
  const apiKey = requireFreePlannerKey(process.env);
  const { model } = input;
  if (!quickCreateModels().models.some(option => option.id === model && option.enabled)) {
    throw new ApiFailure(503, 'FREE_PLANNER_UNAVAILABLE', 'The selected Quick Create model is disabled');
  }
  if (input.action === 'refine' && referenceErrors(proposalToStoryContentV2(input.previousProposal.story)).length > 0) {
    throw new ApiFailure(422, 'VALIDATION_ERROR', 'The previous proposal has invalid Story Bible references');
  }
  const prompt = [
    'Develop the film idea into a complete proposal for a vertical 9:16 short film. Write creative text in the language of the idea unless explicitly asked otherwise.',
    'Return a title, expanded production brief, audience, visual style, target duration, script, Story Bible, and a storyboard with distinct camera shots.',
    'Default to 30 seconds unless asked for a different integer duration within 30–60 seconds. Keep 3–10 shots total. Each shot is 1–10 seconds; the sum of the shots must equal durationTargetSeconds. Verify the total before answering.',
    'Group shots by narrative scene. A continuous setting can use one scene with several shots. Distinguish each shot by framing or action.',
    'Use schemaVersion "2" for the Bible and every shot. Include compact production prompts (up to 2000 characters), camera angle, framing, movement and continuity. Keep audience under 500 characters and visual style under 1450.',
    'Use short unique clientRef values and Bible keys, never database UUIDs, referenceAssetIds or keyframeOverride. Every reference must resolve to a Bible entry. Match each shot location to both continuity states and include state for each subject.',
    'Use the same styleRefId for a recurring character across their shots. Copy the previous shot continuity.end locationId, lighting, propIds, and shared character wardrobeId, heldPropIds and pose verbatim into the next shot continuity.start unless an intentional change occurs.',
    'For each intentional adjacent change, declare intendedTransitions with the matching field (wardrobe, heldProps, pose, location, lighting or props) and a reason. Leave it empty when unchanged.',
    input.action === 'refine'
      ? 'Return the complete updated proposal. Follow the latest instruction; keep the other creative choices and keys where possible.'
      : 'Build the first complete proposal from the supplied idea.',
    JSON.stringify(input.action === 'refine'
      ? { idea: input.idea, previousProposal: input.previousProposal, instruction: input.instruction }
      : { idea: input.idea }),
  ].join('\n');
  const candidate = await fetchGeminiProposal({
    apiKey,
    model,
    prompt,
    responseJsonSchema: proposalJsonSchema,
  });
  const parsed = quickCreateProposalSchema.safeParse(candidate);
  if (!parsed.success) {
    throw new ApiFailure(502, 'FREE_PLANNER_INVALID_OUTPUT', 'Gemini returned an invalid film proposal or shot schedule');
  }
  const proposal = parsed.data;
  const content = proposalToStoryContentV2(proposal.story);
  if (referenceErrors(content).length > 0) {
    throw new ApiFailure(502, 'FREE_PLANNER_INVALID_OUTPUT', 'Gemini returned invalid Story Bible references');
  }
  return {
    proposal,
    provenance: { source: 'LIVE_LLM', model, liveInference: true },
    findings: validate(content, proposal.durationTargetSeconds),
  };
}
