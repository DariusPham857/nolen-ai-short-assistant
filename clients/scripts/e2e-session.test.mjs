import test from 'node:test';
import assert from 'node:assert/strict';
import { signInTestOperator } from '../../tests/e2e/helpers/session.ts';

const response = (status, retryAfter) => ({ status: () => status, headers: () => retryAfter === undefined ? {} : { 'retry-after': retryAfter } });

test('CI session setup honors Retry-After before retrying a throttled login', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const replies = [response(429, '29'), response(204)];
  let calls = 0;
  const request = { post: async () => replies[calls++] };
  const pending = signInTestOperator(request);
  await Promise.resolve();
  t.mock.timers.tick(29999);
  assert.equal(calls, 1, 'must not retry before the server cooldown');
  t.mock.timers.tick(1);
  assert.equal((await pending).status(), 204, 'login resumes after the advertised cooldown');
  assert.equal(calls, 2);
});

test('CI session setup does not retry invalid credentials or unrelated server failures', async () => {
  for (const status of [204, 401, 403, 500]) {
    let calls = 0;
    const request = { post: async () => { calls++; return response(status); } };
    assert.equal((await signInTestOperator(request)).status(), status);
    assert.equal(calls, 1);
  }
});

test('CI session setup returns a repeated throttle instead of an unbounded retry loop', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let calls = 0;
  const request = { post: async () => { calls++; return response(429, '1'); } };
  const pending = signInTestOperator(request);
  await Promise.resolve(); t.mock.timers.tick(2000);
  assert.equal((await pending).status(), 429);
  assert.equal(calls, 2, 'one bounded retry only');
});

test('CI session setup rejects malformed cooldown rather than retrying immediately', async () => {
  let calls = 0;
  const request = { post: async () => { calls++; return response(429, 'invalid'); } };
  await assert.rejects(signInTestOperator(request), /Retry-After/);
  assert.equal(calls, 1);
});
