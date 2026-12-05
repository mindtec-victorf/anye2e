'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { tmpDir } = require('./support/tmp');
const { preflight, dismiss } = require('../packages/core/src/preflight');

const BIN = path.join(__dirname, '../packages/core/bin/anye2e.js');
const LARAVEL = { artisan: '', 'composer.json': '{"require":{"laravel/framework":"^10.0"}}' };

test('laravel without the adapter package reports a pending check with the install command', () => {
  const checks = preflight(tmpDir(LARAVEL));
  const c = checks.find((x) => x.id === 'laravel-adapter');
  assert.equal(c.ok, false);
  assert.equal(c.dismissed, false);
  assert.equal(c.fix, 'composer config repositories.anye2e git https://github.com/mindtec-victorf/anye2e.git && composer require --dev anye2e/laravel:^1.1');
  assert.match(c.message, /test data, test login and query counts/);
});

test('laravel with the adapter package passes', () => {
  const dir = tmpDir({ artisan: '', 'composer.json': '{"require-dev":{"anye2e/laravel":"^1.0"}}' });
  assert.equal(preflight(dir).find((x) => x.id === 'laravel-adapter').ok, true);
});

test('a dismissed check stays quiet until it expires', () => {
  const dir = tmpDir(LARAVEL);
  dismiss(dir, 'laravel-adapter', { hours: 8, outDir: '.anye2e' });
  assert.equal(preflight(dir).find((x) => x.id === 'laravel-adapter').dismissed, true);
  const file = path.join(dir, '.anye2e/preflight.json');
  const state = JSON.parse(fs.readFileSync(file, 'utf8'));
  state.dismissed['laravel-adapter'] = new Date(Date.now() - 1000).toISOString();
  fs.writeFileSync(file, JSON.stringify(state));
  assert.equal(preflight(dir).find((x) => x.id === 'laravel-adapter').dismissed, false);
});

test('other stacks without an adapter get the build-one check', () => {
  const c = preflight(tmpDir({ Gemfile: '' })).find((x) => x.id === 'adapter');
  assert.equal(c.ok, false);
  assert.match(c.message, /docs\/adapter-contract\.md/);
});

test('cli preflight lists pending checks and dismiss silences them', () => {
  const dir = tmpDir(LARAVEL);
  const first = spawnSync(process.execPath, [BIN, 'preflight'], { cwd: dir, encoding: 'utf8' });
  assert.equal(first.status, 1);
  assert.match(first.stdout, /pending +laravel-adapter/);
  assert.match(first.stdout, /npx anye2e preflight --dismiss laravel-adapter/);
  assert.equal(spawnSync(process.execPath, [BIN, 'preflight', '--dismiss', 'laravel-adapter'], { cwd: dir }).status, 0);
  const after = spawnSync(process.execPath, [BIN, 'preflight', '--json'], { cwd: dir, encoding: 'utf8' });
  assert.equal(after.status, 0);
  assert.equal(JSON.parse(after.stdout).checks.find((x) => x.id === 'laravel-adapter').dismissed, true);
});

test('other stacks with their own Playwright config need no adapter', () => {
  const c = preflight(tmpDir({ Gemfile: '' }), { config: { playwrightConfig: 'e2e/playwright.config.mjs' } }).find((x) => x.id === 'adapter');
  assert.equal(c.ok, true);
});
