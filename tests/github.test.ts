import test from 'node:test';
import assert from 'node:assert/strict';
import { isInspectablePath, parseRepoInput } from '../server/services/github.ts';

test('parseRepoInput accepts owner/repo identifiers', () => {
  assert.deepEqual(parseRepoInput('octocat/hello-world'), { owner: 'octocat', repo: 'hello-world' });
});

test('parseRepoInput accepts canonical GitHub repository URLs', () => {
  assert.deepEqual(parseRepoInput('https://github.com/octocat/hello-world.git'), { owner: 'octocat', repo: 'hello-world' });
});

test('parseRepoInput rejects non-GitHub URLs and malformed identifiers', () => {
  assert.throws(() => parseRepoInput('https://example.com/octocat/repo'));
  assert.throws(() => parseRepoInput('octocat'));
  assert.throws(() => parseRepoInput('octocat/repo/extra'));
  assert.throws(() => parseRepoInput('https://github.com/octocat/repo/tree/main'));
});

test('isInspectablePath allows source and configuration files', () => {
  assert.equal(isInspectablePath('src/index.ts'), true);
  assert.equal(isInspectablePath('config/app.yaml'), true);
  assert.equal(isInspectablePath('.env.example'), true);
});

test('isInspectablePath excludes generated and binary assets', () => {
  assert.equal(isInspectablePath('node_modules/react/index.js'), false);
  assert.equal(isInspectablePath('dist/bundle.js'), false);
  assert.equal(isInspectablePath('assets/logo.png'), false);
});
