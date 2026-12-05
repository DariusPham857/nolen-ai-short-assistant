import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../lib/api.ts';

test('UI2-AT-06: API failures preserve code and safe original message for locale-aware rendering', async () => {
  const response = new Response(JSON.stringify({ error: { code: 'VERSION_CONFLICT', message: 'Reload the current storyboard before changing it', requestId: 'test-request' } }), { status: 409 });
  const failure = await api.readApiFailure?.(response);
  assert.equal(failure?.code, 'VERSION_CONFLICT');
  assert.equal(failure?.message, 'Reload the current storyboard before changing it');
});

test('UI2-AT-06: malformed error responses do not expose arbitrary server content', async () => {
  const failure = await api.readApiFailure?.(new Response('private exception stack', { status: 500 }));
  assert.equal(failure?.message, 'Request could not be confirmed. Try again.');
  assert.equal(failure?.code, undefined);
});
