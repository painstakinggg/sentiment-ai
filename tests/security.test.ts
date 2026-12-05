import test from 'node:test';
import assert from 'node:assert/strict';
import { createRateLimit, isPlainObject, resolveAccessPrincipal, validateInspectionInput, validateSettingsInput } from '../server/security.ts';

test('separate access tokens resolve to separate principals', () => {
  const previous = process.env.SENTIMENT_AI_ACCESS_TOKENS;
  process.env.SENTIMENT_AI_ACCESS_TOKENS = JSON.stringify({
    reviewer_a: 'a'.repeat(40),
    reviewer_b: 'b'.repeat(40),
  });
  try {
    assert.deepEqual(resolveAccessPrincipal('a'.repeat(40)), { id: 'reviewer_a' });
    assert.deepEqual(resolveAccessPrincipal('b'.repeat(40)), { id: 'reviewer_b' });
    assert.equal(resolveAccessPrincipal('c'.repeat(40)), null);
  } finally {
    if (previous === undefined) delete process.env.SENTIMENT_AI_ACCESS_TOKENS;
    else process.env.SENTIMENT_AI_ACCESS_TOKENS = previous;
  }
});

test('rate limiter rejects requests after the configured burst threshold', async () => {
  const previousUrl = process.env.SUPABASE_URL;
  const previousKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  const check = createRateLimit(60_000, 3);
  assert.equal((await check('client-a')).allowed, true);
  assert.equal((await check('client-a')).allowed, true);
  assert.equal((await check('client-a')).allowed, true);
  const blocked = await check('client-a');
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds > 0);
  assert.equal((await check('client-b')).allowed, true);
  if (previousUrl !== undefined) process.env.SUPABASE_URL = previousUrl;
  if (previousKey !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = previousKey;
});

test('inspection payload validation rejects malformed and oversized input', () => {
  assert.equal(isPlainObject({ repo: 'owner/repo' }), true);
  assert.equal(isPlainObject([]), false);
  assert.deepEqual(validateInspectionInput({ repo: 'owner/repo', selectedPaths: ['src/index.ts'] }), {
    repo: 'owner/repo', branch: '', selectedPaths: ['src/index.ts'],
  });
  assert.equal(validateInspectionInput({ repo: 'x'.repeat(256) }), null);
  assert.equal(validateInspectionInput({ repo: 'owner/repo', selectedPaths: Array(101).fill('src/a.ts') }), null);
  assert.equal(validateInspectionInput({ repo: 'owner/repo', selectedPaths: ['x'.repeat(501)] }), null);
  assert.equal(validateInspectionInput({ repo: 'owner/repo', unexpected: true }), null);
  assert.equal(validateSettingsInput({ maxFilesToInspect: 12, enableSemgrepAdapter: true })?.maxFilesToInspect, 12);
  assert.equal(validateSettingsInput({ enableSemgrepAdapter: 'yes' }), null);
  assert.equal(validateSettingsInput({ isAdmin: true }), null);
});
