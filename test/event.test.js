'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveEvent, policyFor } = require('../packages/core/src/event');
const { DEFAULTS } = require('../packages/core/src/config');

test('pull request to master is all', () => {
  const ev = resolveEvent({ env: { GITHUB_EVENT_NAME: 'pull_request', GITHUB_BASE_REF: 'master' } });
  assert.deepEqual(ev, { name: 'pr', target: 'master', base: 'origin/master' });
  assert.equal(policyFor(DEFAULTS, ev), 'all');
});

test('pull request to homolog is affected', () => {
  const ev = resolveEvent({ env: { GITHUB_EVENT_NAME: 'pull_request', GITHUB_BASE_REF: 'homolog' } });
  assert.equal(policyFor(DEFAULTS, ev), 'affected');
});

test('push uses the previous commit as base', () => {
  const ev = resolveEvent({ env: { GITHUB_EVENT_NAME: 'push', GITHUB_REF_NAME: 'feature' } });
  assert.deepEqual(ev, { name: 'push', target: 'feature', base: 'HEAD~1' });
});

test('no flag and no ci is manual', () => {
  const ev = resolveEvent({ env: {} });
  assert.equal(ev.name, 'manual');
  assert.equal(ev.base, 'origin/master');
  assert.equal(policyFor(DEFAULTS, ev), 'affected');
});

test('flag pr:master overrides env', () => {
  const ev = resolveEvent({ flag: 'pr:master', env: { GITHUB_EVENT_NAME: 'push' } });
  assert.deepEqual(ev, { name: 'pr', target: 'master', base: 'origin/master' });
});

test('explicit base wins', () => {
  assert.equal(resolveEvent({ flag: 'manual', base: 'develop', env: {} }).base, 'develop');
});

test('unknown event falls back to all', () => {
  assert.equal(policyFor({ events: {} }, { name: 'manual', target: null }), 'all');
});

test('invalid flag is rejected', () => {
  assert.throws(() => resolveEvent({ flag: 'deploy', env: {} }), /event/);
});
