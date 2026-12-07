'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anye2e-flaky-'));
const runDir = path.join(dir, 'run');
fs.mkdirSync(runDir);
const contextFile = path.join(dir, 'context.json');
fs.writeFileSync(contextFile, JSON.stringify({ cwd: dir, runDir, run: { id: 'r1' }, selection: {} }));
process.env.ANYE2E_CONTEXT = contextFile;
const Reporter = require('../packages/core/src/reporter');

const spec = path.join(dir, 'a.spec.js');
const fake = (title) => ({ titlePath: () => ['', 'chromium', 'a.spec.js', title], location: { file: spec }, annotations: [] });
const outcome = (status, retry = 0) => ({ status, retry, duration: 1, attachments: [], error: status === 'failed' ? { message: 'x' } : null });

/** Runs the reporter over `(title, status, retry)` outcomes and returns the tests it wrote to results.json. */
function report(rows) {
  const r = new Reporter();
  for (const [title, status, retry] of rows) r.onTestEnd(fake(title), outcome(status, retry));
  r.onEnd();
  return JSON.parse(fs.readFileSync(path.join(runDir, 'results.json'), 'utf8')).tests;
}

test('a retry that passes keeps the last status and is flaky', () => {
  const [t] = report([['saves', 'failed', 0], ['saves', 'passed', 1]]);
  assert.deepStrictEqual([t.status, t.flaky, t.attempts], ['passed', true, ['failed', 'passed']]);
});

test('a repetition that failed once fails the test and is flaky', () => {
  const [t] = report([['saves', 'failed', 0], ['saves', 'passed', 0], ['saves', 'passed', 0]]);
  assert.deepStrictEqual([t.status, t.flaky, t.attempts], ['failed', true, ['failed', 'passed', 'passed']]);
});

test('a test that always passes is not flaky', () => {
  const [t] = report([['saves', 'passed', 0], ['saves', 'passed', 0]]);
  assert.deepStrictEqual([t.status, t.flaky], ['passed', false]);
});

test('a test that runs once has no attempts list', () => {
  const [t] = report([['opens', 'passed', 0]]);
  assert.strictEqual(t.attempts, undefined);
});

test('marks slow tests, polluters and the line', () => {
  const r = new Reporter();
  r.onTestEnd({ ...fake('slow'), timeout: 1000, location: { file: spec, line: 7 }, annotations: [{ type: 'anye2e-polluter', description: '2' }] }, { ...outcome('passed'), duration: 600 });
  r.onEnd();
  const [t] = JSON.parse(fs.readFileSync(path.join(runDir, 'results.json'), 'utf8')).tests;
  assert.deepStrictEqual([t.slow, t.polluter, t.line], [true, 2, 7]);
});
