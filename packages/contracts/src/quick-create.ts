import { z } from 'zod';
import { findingSchema, storyProposalV2Schema } from './story.js';

export const QUICK_CREATE_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-4-hydrogen'] as const;
export const quickCreateModelSchema = z.enum(QUICK_CREATE_MODELS);
export const QUICK_CREATE_DEFAULT_MODEL = QUICK_CREATE_MODELS[0];
export type QuickCreateModel = z.infer<typeof quickCreateModelSchema>;

export const quickCreateModelsResponseSchema = z.object({
  defaultModel: quickCreateModelSchema,
  models: z.array(z.object({ id: quickCreateModelSchema, enabled: z.boolean() }).strict()),
}).strict();

export const quickCreateProposalSchema = z.object({
  title: z.string().trim().min(1).max(255),
  brief: z.string().trim().min(1).max(10000),
  audience: z.string().trim().min(1).max(500),
  visualStyle: z.string().trim().min(1).max(1450),
  durationTargetSeconds: z.number().int().min(30).max(60),
  story: storyProposalV2Schema,
}).strict().superRefine((proposal, ctx) => {
  const shots = proposal.story.scenes.flatMap(scene => scene.shots);
  if (shots.length < 3 || shots.some(shot => shot.spec.durationSeconds > 10)) {
    ctx.addIssue({ code: 'custom', path: ['story', 'scenes'], message: 'Use 3–10 shots of at most ten seconds each' });
  }
  const duration = shots.reduce((sum, shot) => sum + shot.spec.durationSeconds, 0);
  if (duration !== proposal.durationTargetSeconds) {
    ctx.addIssue({ code: 'custom', path: ['durationTargetSeconds'], message: 'Shot durations must add up to the film duration' });
  }
});

const proposalInput = z.object({
  idea: z.string().trim().min(1).max(10000),
  model: quickCreateModelSchema.default(QUICK_CREATE_DEFAULT_MODEL),
});

export const quickCreateRequestSchema = z.discriminatedUnion('action', [
  proposalInput.extend({ action: z.literal('generate') }).strict(),
  proposalInput.extend({
    action: z.literal('refine'),
    instruction: z.string().trim().min(1).max(4000),
    previousProposal: quickCreateProposalSchema,
  }).strict(),
]);

export const quickCreateResponseSchema = z.object({
  proposal: quickCreateProposalSchema,
  provenance: z.object({
    source: z.literal('LIVE_LLM'), liveInference: z.literal(true), model: quickCreateModelSchema,
  }).strict(),
  findings: z.array(findingSchema),
}).strict();

export type QuickCreateRequest = z.input<typeof quickCreateRequestSchema>;
export type QuickCreateResponse = z.infer<typeof quickCreateResponseSchema>;
