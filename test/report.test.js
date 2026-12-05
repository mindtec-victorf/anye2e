'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { tmpDir } = require('./support/tmp');
const { writeReport } = require('../packages/core/src/report');

/** Creates a run directory with results, perf summary, matrix and ledger. */
function runDir() {
  const results = {
    schema: 'anye2e.results/1',
    run: { id: 'r1', event: { name: 'manual', target: null }, policy: 'all', mode: 'medium', sha: 'a'.repeat(40) },
    tests: [
      { spec: 'e2e/specs/a.spec.ts', title: 'creates <b>x</b> @T1-R1', tags: ['T1-R1'], status: 'passed', durationMs: 10, captures: [{ label: 'list', path: 'artifacts/a/list.png' }] },
      { spec: 'e2e/specs/b.spec.ts', title: 'edits', tags: [], status: 'failed', durationMs: 5, captures: [], error: 'expected Nope see https://acme.com/help' },
    ],
  };
  return tmpDir({
    'results.json': JSON.stringify(results),
    'perf-summary.json': JSON.stringify({ specs: { 'e2e/specs/a.spec.ts': { requests: 3, p95TtfbMs: 120, maxQueries: 4, lcpMs: 900, cls: 0, inpMs: null } }, regressions: [{ spec: 'e2e/specs/a.spec.ts', metric: 'maxQueries', baseline: 2, current: 4 }], overBudget: [] }),
    'requirements.json': JSON.stringify({ requirements: [{ id: 'T1-R1', title: 'Creates', e2e: { status: 'passed', tests: [] }, unit: { status: 'missing', tests: [] } }] }),
    'ledger.jsonl': '{"model":"Benefit","id":1}\n{"model":"Benefit","id":2}\n{"model":"User","id":3}\n',
  });
}

test('report renders counts and test rows', () => {
  const html = fs.readFileSync(writeReport(runDir()), 'utf8');
  assert.match(html, /1 passed/);
  assert.match(html, /1 failed/);
  assert.match(html, /creates &lt;b&gt;x&lt;\/b&gt;/);
});

test('report references captures with relative paths', () => {
  assert.match(fs.readFileSync(writeReport(runDir()), 'utf8'), /<img src="artifacts\/a\/list\.png"/);
});

test('report has no external resources', () => {
  const html = fs.readFileSync(writeReport(runDir()), 'utf8');
  assert.doesNotMatch(html, /(src|href)="https?:/);
});

test('report shows performance, requirements and ledger volume per model', () => {
  const html = fs.readFileSync(writeReport(runDir()), 'utf8');
  assert.match(html, /maxQueries 2 → 4/);
  assert.match(html, /T1-R1/);
  assert.match(html, /<td>Benefit<\/td><td>2<\/td>/);
});

test('report command regenerates the latest run', () => {
  const project = tmpDir({ 'anye2e.config.mjs': "export default { baseURL: 'http://localhost:8000' };\n" });
  const dir = runDir();
  fs.mkdirSync(path.join(project, '.anye2e/runs'), { recursive: true });
  fs.renameSync(dir, path.join(project, '.anye2e/runs/r1'));
  fs.writeFileSync(path.join(project, '.anye2e/runs/latest'), 'r1\n');
  const res = spawnSync(process.execPath, [path.join(__dirname, '../packages/core/bin/anye2e.js'), 'report'], { cwd: project, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  assert.ok(fs.existsSync(path.join(project, '.anye2e/runs/r1/index.html')));
});

test('report of a run whose Playwright never started shows no tests', () => {
  assert.match(fs.readFileSync(writeReport(tmpDir()), 'utf8'), /0 passed/);
});

test('report marks a flaky test and counts the flaky ones', () => {
  const dir = runDir();
  const file = path.join(dir, 'results.json');
  const results = JSON.parse(fs.readFileSync(file, 'utf8'));
  Object.assign(results.tests[1], { flaky: true, attempts: ['passed', 'failed'] });
  fs.writeFileSync(file, JSON.stringify(results));
  const html = fs.readFileSync(writeReport(dir), 'utf8');
  assert.match(html, /1 flaky/);
  assert.match(html, /class="pill flaky" title="passed, failed"/);
});

test('report without flaky tests shows no flaky count', () => {
  assert.doesNotMatch(fs.readFileSync(writeReport(runDir()), 'utf8'), /flaky<\/span>/);
});
