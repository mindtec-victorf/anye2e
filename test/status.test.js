'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { tmpDir } = require('./support/tmp');
const { project } = require('./support/project');
const { restoreEnv } = require('./support/env');
const { publishStatus, verifyStatus, describeRun } = require('../packages/core/src/status');

const FAKE_BIN = path.join(__dirname, 'fixtures/bin');
const BIN = path.join(__dirname, '../packages/core/bin/anye2e.js');
const SHA = 'b'.repeat(40);

/** Runs a function with the fake gh on PATH and returns the gh calls it made. */
async function withFakeGh(fn, statusJson) {
  const log = path.join(tmpDir(), 'gh.jsonl');
  const statusFile = path.join(tmpDir(), 'status.json');
  if (statusJson) fs.writeFileSync(statusFile, JSON.stringify(statusJson));
  const saved = { ...process.env };
  Object.assign(process.env, { PATH: `${FAKE_BIN}${path.delimiter}${process.env.PATH}`, FAKE_GH_LOG: log, FAKE_GH_STATUS: statusFile });
  try {
    const result = await fn();
    return { result, calls: fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [] };
  } finally {
    restoreEnv(saved);
  }
}

test('describeRun stays within 140 chars', () => {
  const d = describeRun({ passed: 12, total: 12, who: 'x'.repeat(200), host: 'h', version: '1.0.0' });
  assert.ok(d.length <= 140);
  assert.match(d, /^12\/12 passed/);
});

test('publishes success with description', async () => {
  const { calls } = await withFakeGh(() => publishStatus({ sha: SHA, state: 'success', description: '2/2 passed', context: 'anye2e/full', cwd: process.cwd() }));
  const post = calls.find((c) => c[0] === 'api' && c[1].includes('/statuses/'));
  assert.deepEqual(post.slice(0, 2), ['api', `repos/acme/app/statuses/${SHA}`]);
  assert.ok(post.includes('state=success'));
  assert.ok(post.includes('context=anye2e/full'));
  assert.ok(post.includes('description=2/2 passed'));
});

test('verify passes on success', async () => {
  const { result } = await withFakeGh(() => verifyStatus({ sha: SHA, context: 'anye2e/full', cwd: process.cwd() }), { statuses: [{ context: 'anye2e/full', state: 'success', description: '2/2 passed' }] });
  assert.deepEqual(result, { ok: true, state: 'success', description: '2/2 passed' });
});

test('verify fails on missing or failure state', async () => {
  const missing = await withFakeGh(() => verifyStatus({ sha: SHA, context: 'anye2e/full', cwd: process.cwd() }));
  assert.equal(missing.result.ok, false);
  const failed = await withFakeGh(() => verifyStatus({ sha: SHA, context: 'anye2e/full', cwd: process.cwd() }), { statuses: [{ context: 'anye2e/full', state: 'failure' }] });
  assert.equal(failed.result.ok, false);
});

test('cli verify prints the run hint on failure', async () => {
  const { dir } = project();
  const { result } = await withFakeGh(() => spawnSync(process.execPath, [BIN, 'verify'], { cwd: dir, encoding: 'utf8' }));
  assert.equal(result.status, 1);
  assert.match(result.stdout, /no passing anye2e\/full status for [0-9a-f]{7}; run: npx anye2e run --all/);
});

test('cli verify without gh exits 3', () => {
  const { dir } = project();
  let bin = tmpDir();
  const gitPath = spawnSync('which', ['git'], { encoding: 'utf8' }).stdout.trim();
  if (process.platform === 'win32') {
    bin = path.dirname(gitPath);
    assert.ok(!fs.existsSync(path.join(bin, 'gh.exe')), `${bin} has gh`);
  } else {
    fs.symlinkSync(gitPath, path.join(bin, 'git'));
  }
  const res = spawnSync(process.execPath, [BIN, 'verify'], { cwd: dir, encoding: 'utf8', env: { ...process.env, PATH: bin } });
  assert.equal(res.status, 3);
});

test('commands run through cmd.exe on Windows keep every argument whole', () => {
  const { commandFor } = require('../packages/core/src/command');
  assert.deepEqual(commandFor('gh', ['api', 'a b & c'], 'linux'), ['gh', ['api', 'a b & c'], {}]);
  assert.deepEqual(commandFor('gh', ['api', 'description=2/2 passed · by A & B'], 'win32'), ['gh "api" "description=2/2 passed · by A & B"', [], { shell: true }]);
  assert.throws(() => commandFor('gh', ['say "hi"'], 'win32'), /double quote/);
});
