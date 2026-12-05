import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { InspectionRecord } from '../src/types/inspection.ts';

test('HTTP auth, cross-principal IDOR isolation, and burst throttling', { skip: Boolean(process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) }, async () => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'sentiment-http-test-'));
  process.env.SENTIMENT_AI_DATA_DIR = dataDir;
  process.env.NODE_ENV = 'test';
  delete process.env.VERCEL;
  const tokenA = 'reviewer-a-' + 'a'.repeat(40);
  const tokenB = 'reviewer-b-' + 'b'.repeat(40);
  process.env.SENTIMENT_AI_ACCESS_TOKENS = JSON.stringify({ reviewer_a: tokenA, reviewer_b: tokenB });
  delete process.env.SENTIMENT_AI_ACCESS_TOKEN;

  const [{ createApp }, { saveInspection }] = await Promise.all([import('../server.ts'), import('../server/db/store.ts')]);
  const server = createApp().listen(0);
  const inspectionId = 'http-isolation-' + randomUUID();
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server did not bind to a TCP port.');
    const base = 'http://127.0.0.1:' + address.port;

    const record = { id: inspectionId, createdAt: new Date().toISOString() } as InspectionRecord;
    await saveInspection(record, 'reviewer_a');

    const anonymous = await fetch(base + '/api/inspections');
    assert.equal(anonymous.status, 401);

    const ownerRead = await fetch(base + '/api/inspections/' + inspectionId, {
      headers: { Authorization: 'Bearer ' + tokenA },
    });
    assert.equal(ownerRead.status, 200);

    const otherUserRead = await fetch(base + '/api/inspections/' + inspectionId, {
      headers: { Authorization: 'Bearer ' + tokenB },
    });
    assert.equal(otherUserRead.status, 404);

    const otherUserExport = await fetch(base + '/api/inspections/' + inspectionId + '/export', {
      headers: { Authorization: 'Bearer ' + tokenB },
    });
    assert.equal(otherUserExport.status, 404);

    const otherUserDelete = await fetch(base + '/api/inspections/' + inspectionId, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer ' + tokenB },
    });
    assert.equal(otherUserDelete.status, 404);

    const ownerReadAfterAttempt = await fetch(base + '/api/inspections/' + inspectionId, {
      headers: { Authorization: 'Bearer ' + tokenA },
    });
    assert.equal(ownerReadAfterAttempt.status, 200);

    const ownerSettings = await fetch(base + '/api/settings', {
      method: 'PUT',
      headers: { Authorization: 'Bearer ' + tokenA, 'Content-Type': 'application/json' },
      body: JSON.stringify({ maxFilesToInspect: 9 }),
    });
    assert.equal(ownerSettings.status, 200);

    const otherUserSettings = await fetch(base + '/api/settings', {
      headers: { Authorization: 'Bearer ' + tokenB },
    });
    assert.equal(otherUserSettings.status, 200);
    assert.equal(((await otherUserSettings.json()) as { maxFilesToInspect: number }).maxFilesToInspect, 12);

    const malformedSettings = await fetch(base + '/api/settings', {
      method: 'PUT',
      headers: { Authorization: 'Bearer ' + tokenA, 'Content-Type': 'application/json' },
      body: JSON.stringify({ isAdmin: true }),
    });
    assert.equal(malformedSettings.status, 400);

    const malformedJson = await fetch(base + '/api/inspections/run', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + tokenA, 'Content-Type': 'application/json' },
      body: '{\"repo\":',
    });
    assert.equal(malformedJson.status, 400);
    const malformedBody = await malformedJson.text();
    assert.ok(malformedBody.includes('Malformed request payload.'));
    assert.ok(!malformedBody.includes('SyntaxError') && !malformedBody.includes('stack'));

    const results: number[] = [];
    for (let i = 0; i < 20; i++) {
      const response = await fetch(base + '/api/inspections/run', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + tokenA,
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
    await import('../server/db/store.ts').then(({ deleteInspection }) => deleteInspection(inspectionId, 'reviewer_a'));
    await rm(dataDir, { recursive: true, force: true });
  }
});
