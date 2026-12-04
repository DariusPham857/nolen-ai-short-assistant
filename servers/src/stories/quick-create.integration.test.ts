import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { quickCreateResponseSchema } from '@nolen/contracts';
import { app } from '../app.js';
import { unlock } from '../auth/sessions.js';
import { pgClient } from '../db/index.js';
import { migrateDatabase } from '../db/migrate.js';

const token = 'test-only-operator-token-32-bytes-minimum';
const origin = 'http://127.0.0.1:3000';
const idea = 'Một người thợ sửa đèn trong xưởng vắng.';
const defaultModel = 'gemini-3.5-flash-lite';
const alternate = 'gemini-3.8-flash';
const initialRequest = { action: 'generate', idea };
let cookie: string;

function request(path: string, body?: unknown, authenticated = true) {
  return app.request(`${origin}/api/quick-create/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Origin: origin, Cookie: authenticated ? cookie : '', 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function sample(durations = [7, 8, 8, 7], locationId = 'room') {
  const state = { locationId, lighting: 'Ánh đèn ấm', propIds: [], characterStates: [] };
  return {
    title: 'Ngọn đèn cuối phố', brief: idea, audience: 'Khán giả yêu thích phim ngắn',
    visualStyle: 'Điện ảnh hiện thực', durationTargetSeconds: 30,
    story: {
      script: 'Người thợ sửa lại chiếc đèn.',
      storyBible: {
        schemaVersion: '2', narrative: 'Nhịp điệu chậm', characters: [], wardrobes: [], props: [],
        locations: [{ id: 'room', name: 'Xưởng', description: 'Xưởng yên tĩnh' }],
        styleRefs: [{ id: 'warm', name: 'Ấm', description: 'Ánh đèn hổ phách' }],
      },
      scenes: [{ title: 'Xưởng', clientRef: 'workshop', shots: durations.map((durationSeconds, index) => ({
        clientRef: `shot-${index}`,
        spec: {
          schemaVersion: '2', shotType: 'ESTABLISHING', durationSeconds,
          prompt: 'Ánh đèn chiếu qua cửa sổ', negativePrompt: '', styleRefId: 'warm', subjectIds: [],
          locationId, continuity: { start: state, end: state }, intendedTransitions: [],
          camera: { angle: 'EYE_LEVEL', framing: 'Wide', movement: 'Static' },
        },
      })) }],
    },
  };
}

function gemini(output: unknown) {
  return new Response(JSON.stringify({
    candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(output) }] } }],
  }));
}

async function counts() {
  return pgClient`
    SELECT (SELECT count(*) FROM films) AS films,
           (SELECT count(*) FROM story_revisions) AS revisions,
           (SELECT count(*) FROM attempts) AS attempts,
           (SELECT count(*) FROM film_budget_accounts) AS accounts,
           (SELECT count(*) FROM budget_limit_events) AS budget_audit,
           (SELECT count(*) FROM cost_ledger_events) AS ledger
  `;
}

beforeAll(async () => {
  process.env.OPERATOR_TOKEN = token;
  await migrateDatabase(process.env.DATABASE_URL!);
  cookie = `nolen_session=${await unlock(token)}`;
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
afterAll(async () => { await pgClient.end(); });

it('proposes and refines in Vietnamese with one selected-model request per turn and no domain writes', async () => {
  vi.stubEnv('GEMINI_API_KEY', 'test-only-key');
  vi.stubEnv('GEMINI_NO_BILLING_ATTESTED', 'true');
  vi.stubEnv('GEMINI_QUICK_CREATE_MODELS', `${defaultModel},${alternate}`);
  const fetchGemini = vi.fn<typeof fetch>().mockImplementation(async () => gemini(sample()));
  vi.stubGlobal('fetch', fetchGemini);
  const before = await counts();

  const available = await request('models');
  expect(available.status).toBe(200);
  expect(await available.json()).toMatchObject({
    defaultModel,
    models: [
      { id: defaultModel, enabled: true },
      { id: alternate, enabled: true },
      { id: 'gemini-4-hydrogen', enabled: false },
    ],
  });
  const first = await request('proposals', initialRequest);
  expect(first.status).toBe(200);
  const result = quickCreateResponseSchema.parse(await first.json());
  expect(result).toMatchObject({ proposal: sample(), findings: [], provenance: { source: 'LIVE_LLM', model: defaultModel } });
  const instruction = 'Giữ nguyên nhân vật và đổi sang chạng vạng.';
  const second = await request('proposals', { action: 'refine', model: alternate, idea, instruction, previousProposal: result.proposal });
  expect(second.status).toBe(200);
  expect(await second.json()).toMatchObject({ provenance: { model: alternate } });
  expect(fetchGemini).toHaveBeenCalledTimes(2);
  expect(String(fetchGemini.mock.calls[1]?.[0])).toContain(`/models/${alternate}:generateContent`);
  const geminiRequest = JSON.parse(fetchGemini.mock.calls[1]?.[1]?.body as string) as { contents: { parts: { text: string }[] }[] };
  const prompt = geminiRequest.contents[0].parts[0].text;
  expect(prompt).toContain(idea);
  expect(prompt).toContain(instruction);
  expect(prompt).toContain(result.proposal.title);
  expect(await counts()).toEqual(before);
});

it('rejects requests outside authentication, billing attestation, and the enabled model list before Gemini', async () => {
  vi.stubEnv('GEMINI_API_KEY', 'test-only-key');
  vi.stubEnv('GEMINI_QUICK_CREATE_MODELS', '');
  vi.stubEnv('GEMINI_NO_BILLING_ATTESTED', 'false');
  const fetchGemini = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', fetchGemini);

  expect((await request('models', undefined, false)).status).toBe(401);
  expect((await request('proposals', initialRequest, false)).status).toBe(401);
  const rejected = await request('proposals', initialRequest);
  expect(rejected.status).toBe(422);
  expect(await rejected.json()).toMatchObject({ error: { code: 'FREE_PLANNER_BILLING_UNATTESTED' } });

  vi.stubEnv('GEMINI_NO_BILLING_ATTESTED', 'true');
  const disabled = await request('proposals', { ...initialRequest, model: alternate });
  expect(disabled.status).toBe(503);
  expect(await disabled.json()).toMatchObject({ error: { code: 'FREE_PLANNER_UNAVAILABLE' } });
  expect((await request('proposals', { ...initialRequest, model: 'other-model' })).status).toBe(422);
  const badContext = { action: 'refine', idea, instruction: 'Đổi ánh sáng', previousProposal: sample(undefined, 'missing') };
  expect((await request('proposals', badContext)).status).toBe(422);
  expect(fetchGemini).not.toHaveBeenCalled();
});

it('rejects invalid provider JSON, references and shot timings without retry', async () => {
  vi.stubEnv('GEMINI_API_KEY', 'test-only-key');
  vi.stubEnv('GEMINI_QUICK_CREATE_MODELS', '');
  vi.stubEnv('GEMINI_NO_BILLING_ATTESTED', 'true');
  const fetchGemini = vi.fn<typeof fetch>()
    .mockImplementationOnce(async () => new Response('invalid JSON'))
    .mockImplementationOnce(async () => new Response('null'))
    .mockImplementationOnce(async () => gemini(sample(undefined, 'missing')))
    .mockImplementationOnce(async () => gemini(sample([30])))
    .mockImplementationOnce(async () => gemini(sample([11, 10, 9])))
    .mockImplementationOnce(async () => gemini(sample([9, 9, 9])));
  vi.stubGlobal('fetch', fetchGemini);
  for (let index = 0; index < 6; index++) {
    const response = await request('proposals', initialRequest);
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ error: { code: 'FREE_PLANNER_INVALID_OUTPUT' } });
  }
  expect(fetchGemini).toHaveBeenCalledTimes(6);
});
