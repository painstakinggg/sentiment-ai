import test from 'node:test';
import assert from 'node:assert/strict';

test('protected API rejects anonymous callers and throttles a 20-request burst', async () => {
  process.env.VERCEL = '1';
  process.env.SENTIMENT_AI_ACCESS_TOKEN = 'sentinel-test-token-' + 'x'.repeat(32);
  delete process.env.SENTIMENT_AI_ACCESS_TOKENS;
  const { createApp } = await import('../server.ts');
  const server = createApp().listen(0);
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server did not bind to a TCP port.');
    const base = 'http://127.0.0.1:' + address.port;

    const anonymous = await fetch(base + '/api/inspections');
    assert.equal(anonymous.status, 401);

    const results: number[] = [];
    for (let i = 0; i < 20; i++) {
      const response = await fetch(base + '/api/inspections/run', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + process.env.SENTIMENT_AI_ACCESS_TOKEN,
          'Content-Type': 'application/json',
        },
        body: '{}',
      });
      results.push(response.status);
    }
    assert.ok(results.includes(429), 'a rapid request burst must be throttled with HTTP 429');
    assert.ok(results.filter((status) => status === 429).length >= 10);
    assert.ok(results.every((status) => status === 400 || status === 429));
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
