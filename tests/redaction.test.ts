import test from 'node:test';
import assert from 'node:assert/strict';
import { redactSensitiveText } from '../server/security/redaction.ts';

test('redacts common provider credentials and database passwords', () => {
  const providerToken = ['ghp_', 'abcdefghijklmnopqrstuvwxyz', '1234567890'].join('');
  const aiKey = ['AIza', '0123456789', 'abcdefghijklmnop'].join('');
  const dbPassword = ['super-secret', '-password'].join('');
  const input = [
    'const token = "' + providerToken + '";',
    'api_key: "' + aiKey + '"',
    'postgres://reviewer:' + dbPassword + '@db.example.test:5432/app',
  ].join('\n');

  const output = redactSensitiveText(input);
  assert.ok(!output.includes(providerToken));
  assert.ok(!output.includes(aiKey));
  assert.ok(!output.includes(dbPassword));
  assert.equal((output.match(/\[REDACTED\]/g) || []).length, 3);
});

test('redacts complete PEM private key blocks', () => {
  const begin = ['-----BEGIN ', 'PRIVATE KEY-----'].join('');
  const end = ['-----END ', 'PRIVATE KEY-----'].join('');
  const input = begin + '\nprivate-material\n' + end;
  const output = redactSensitiveText(input);
  assert.ok(!output.includes('private-material'));
  assert.equal(output, '[REDACTED]');
});

test('preserves ordinary source text', () => {
  const input = 'const message = "hello world";';
  assert.equal(redactSensitiveText(input), input);
});
