'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { startApp } = require('./support/pw');
const { e2eProject } = require('./support/e2eproject');
const { foldState } = require('../packages/core/src/events');

const BIN = path.join(__dirname, '../packages/core/bin/anye2e.js');
const SLOW = "import { test } from 'anye2e';\n\ntest('waits', async ({ visit, page }) => {\n  await visit('benefits.index');\n  await page.waitForTimeout(4000);\n});\n";
let app;
test.before(async () => { app = await startApp(); });
test.after(() => app.stop());

/** Reads the events of the latest run of a project. */
function events(p) {
  return fs.readFileSync(path.join(p.latest(), 'events.ndjson'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
}

/** Polls a condition until it holds or the timeout passes. */
async function until(fn, ms = 20000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('condition not met');
}

test('every run writes an ordered event log', () => {
  const p = e2eProject(app.baseURL);
  assert.equal(p.cli('run', '--all').status, 0);
  const ev = events(p);
  assert.deepEqual([...new Set(ev.map((e) => e.stage))], ['run', 'plan', 'playwright', 'suite', 'test_begin', 'test_end', 'post', 'done']);
  assert.equal(ev[0].pid > 0, true);
  assert.equal(ev.filter((e) => e.stage === 'test_end').length, 2);
  assert.deepEqual(ev.at(-1).ok, true);
  assert.ok(ev.every((e) => typeof e.ts === 'string' && typeof e.elapsedMs === 'number'));
});

test('--events streams the same lines and --json ends with the run result', () => {
  const p = e2eProject(app.baseURL);
  const res = p.cli('run', '--all', '--events', '--json');
  const lines = res.stdout.trim().split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l));
  assert.ok(lines.some((l) => l.stage === 'test_end'));
  const result = lines.at(-1);
  assert.equal(result.schema, 'anye2e.run/1');
  assert.equal(result.ok, true);
  assert.deepEqual([result.selected, result.passed, result.failed], [2, 2, 0]);
  assert.ok(fs.existsSync(path.join(p.dir, result.results)));
});

test('foldState summarizes progress, current tests and failures', () => {
  const s = foldState([
    { stage: 'run', id: 'r', pid: 1, ts: 't0' },
    { stage: 'plan', selected: 3, policy: 'all' },
    { stage: 'test_begin', spec: 'a', title: 'x' },
    { stage: 'test_end', spec: 'a', title: 'x', status: 'failed', error: 'boom' },
    { stage: 'test_begin', spec: 'b', title: 'y' },
  ]);
  assert.equal(s.state, 'running');
  assert.deepEqual([s.total, s.done, s.passed, s.failed], [3, 1, 0, 1]);
  assert.deepEqual(s.current, [{ spec: 'b', title: 'y' }]);
  assert.deepEqual(s.failures, [{ spec: 'a', title: 'x', error: 'boom' }]);
});

test('status reports a run in progress and stop ends it', async () => {
  const p = e2eProject(app.baseURL, { specs: { 'e2e/specs/slow.spec.ts': SLOW } });
  const child = spawn(process.execPath, [BIN, 'run', '--all'], { cwd: p.dir, env: { ...process.env, ANYE2E_TOKEN: 'secret' }, stdio: 'ignore' });
  const exited = new Promise((r) => child.on('close', r));
  const running = await until(() => {
    const r = p.cli('status', '--json');
    if (r.status !== 0) return null;
    const s = JSON.parse(r.stdout);
    return s.state === 'running' && s.current.some((c) => c.spec === 'e2e/specs/slow.spec.ts') ? s : null;
  });
  assert.equal(running.schema, 'anye2e.state/1');
  assert.match(p.cli('status').stdout, /running .* \d+\/3/);
  assert.equal(p.cli('stop').status, 0);
  const code = await exited;
  assert.notEqual(code, 0);
  const final = JSON.parse(p.cli('status', '--json').stdout);
  assert.equal(final.state, 'stopped');
});

test('status without runs says so', () => {
  const p = e2eProject(app.baseURL);
  const r = p.cli('status');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no run found/);
});
