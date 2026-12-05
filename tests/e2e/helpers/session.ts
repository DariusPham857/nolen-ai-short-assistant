import type { APIRequestContext } from '@playwright/test';

/** Respect the real localhost login limiter; retry once only after its advertised cooldown. */
export async function signInTestOperator(request: APIRequestContext) {
  const submit = () => request.post('/api/operator/session', {
    headers: { Origin: 'http://127.0.0.1:3000' },
    data: { token: 'test-only-operator-token-32-bytes-minimum' },
  });
  const response = await submit();
  if (response.status() !== 429) return response;

  const retryAfter = response.headers()['retry-after'];
  const seconds = Number(retryAfter);
  if (!/^\d+$/.test(retryAfter ?? '') || seconds > 60) {
    throw new Error("Expected Retry-After seconds within the 60-second login limiter window");
  }
  await new Promise(resolve => setTimeout(resolve, (seconds + 1) * 1000));
  return submit();
}
