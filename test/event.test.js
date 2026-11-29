'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { tmpDir } = require('./support/tmp');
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

test('push in ci diffs against the before sha of the event', () => {
  const file = path.join(tmpDir(), 'event.json');
  fs.writeFileSync(file, JSON.stringify({ before: 'a'.repeat(40) }));
  const ev = resolveEvent({ env: { GITHUB_EVENT_NAME: 'push', GITHUB_REF_NAME: 'feature', GITHUB_EVENT_PATH: file } });
  assert.deepEqual(ev, { name: 'push', target: 'feature', base: 'a'.repeat(40) });
});

test('push of a new branch in ci falls back to the upstream', () => {
  const file = path.join(tmpDir(), 'event.json');
  fs.writeFileSync(file, JSON.stringify({ before: '0'.repeat(40) }));
  assert.equal(resolveEvent({ env: { GITHUB_EVENT_NAME: 'push', GITHUB_EVENT_PATH: file } }).base, '@{upstream}');
});

test('local push diffs against the upstream branch', () => {
  assert.equal(resolveEvent({ flag: 'push', env: {} }).base, '@{upstream}');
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
