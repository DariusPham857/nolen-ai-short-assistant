import { Hono } from 'hono';
import { quickCreateRequestSchema } from '@nolen/contracts';
import { boundedJson, installBoundary, requireOperator } from './boundary.js';
import { planQuickCreate, quickCreateModels } from '../stories/quick-create.js';

/** Authenticated planning before a Film exists, with no create or approval side effects. */
export function createQuickCreateApi() {
  const api = new Hono();
  installBoundary(api);
  api.get('/api/quick-create/models', async c => {
    await requireOperator(c);
    return c.json(quickCreateModels());
  });
  api.post('/api/quick-create/proposals', async c => {
    await requireOperator(c);
    const input = quickCreateRequestSchema.parse(await boundedJson(c.req.raw, 1024 * 1024));
    return c.json(await planQuickCreate(input));
  });
  return api;
}
