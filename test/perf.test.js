'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { tmpDir } = require('./support/tmp');
const { evaluatePerf, acceptBaseline, summarize } = require('../packages/core/src/perf');
const { DEFAULTS } = require('../packages/core/src/config');

/** Writes a perf file for one spec into a fresh run directory. */
function runWith({ ttfb = 100, queries = 4, lcp = 1000 } = {}) {
  const runDir = tmpDir();
  fs.mkdirSync(path.join(runDir, 'perf'));
  const requests = [
    { url: 'http://x/a', ttfbMs: ttfb, serverTiming: [{ name: 'db', dur: 3, desc: `queries=${queries}` }] },
    { url: 'http://x/b.png', ttfbMs: 5, serverTiming: [] },
  ];
  fs.writeFileSync(path.join(runDir, 'perf/a.json'), JSON.stringify({ schema: 'anye2e.perf/1', spec: 'e2e/specs/a.spec.ts', tests: [{ title: 't', requests, pages: [{ url: 'http://x/a', ttfbMs: ttfb, lcpMs: lcp, cls: 0.01, inpMs: null }] }] }));
  return runDir;
}

const config = (perf = {}) => ({ ...DEFAULTS, perf: { ...DEFAULTS.perf, ...perf } });

test('queries counted from server-timing db desc', () => {
  const s = summarize({ tests: [{ requests: [{ ttfbMs: 1, serverTiming: [{ name: 'db', desc: 'queries=47' }] }], pages: [] }] });
  assert.equal(s.maxQueries, 47);
});

test('first run creates baseline', () => {
  const baselineDir = tmpDir();
  const r = evaluatePerf({ runDir: runWith(), config: config(), baselineDir });
  assert.deepEqual(r.regressions, []);
  assert.ok(fs.existsSync(path.join(baselineDir, 'e2e-specs-a-spec-ts.json')));
});

test('run without regression replaces baseline', () => {
  const baselineDir = tmpDir();
  evaluatePerf({ runDir: runWith({ ttfb: 100 }), config: config(), baselineDir });
  evaluatePerf({ runDir: runWith({ ttfb: 110 }), config: config(), baselineDir });
  assert.equal(JSON.parse(fs.readFileSync(path.join(baselineDir, 'e2e-specs-a-spec-ts.json'), 'utf8')).p95TtfbMs, 110);
});

test('regression keeps old baseline and writes pending', () => {
  const baselineDir = tmpDir();
  evaluatePerf({ runDir: runWith({ queries: 4 }), config: config(), baselineDir });
  const r = evaluatePerf({ runDir: runWith({ queries: 40 }), config: config(), baselineDir });
  assert.deepEqual(r.regressions.map((x) => [x.spec, x.metric, x.baseline, x.current]), [['e2e/specs/a.spec.ts', 'maxQueries', 4, 40]]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(baselineDir, 'e2e-specs-a-spec-ts.json'), 'utf8')).maxQueries, 4);
  assert.ok(fs.existsSync(path.join(baselineDir, 'pending/e2e-specs-a-spec-ts.json')));
});

test('accept moves pending into baseline', () => {
  const baselineDir = tmpDir();
  evaluatePerf({ runDir: runWith({ queries: 4 }), config: config(), baselineDir });
  evaluatePerf({ runDir: runWith({ queries: 40 }), config: config(), baselineDir });
  assert.deepEqual(acceptBaseline({ baselineDir }), ['e2e-specs-a-spec-ts']);
  assert.equal(JSON.parse(fs.readFileSync(path.join(baselineDir, 'e2e-specs-a-spec-ts.json'), 'utf8')).maxQueries, 40);
  assert.ok(!fs.existsSync(path.join(baselineDir, 'pending/e2e-specs-a-spec-ts.json')));
});

test('budget hit is reported', () => {
  const r = evaluatePerf({ runDir: runWith({ ttfb: 900, lcp: 3000 }), config: config({ budgets: { ttfb: 800, lcp: 2500, queries: 10 } }), baselineDir: tmpDir() });
  assert.deepEqual(r.overBudget.map((b) => b.metric).sort(), ['lcp', 'ttfb']);
});

test('summary file is written to the run', () => {
  const runDir = runWith();
  evaluatePerf({ runDir, config: config(), baselineDir: tmpDir() });
  const s = JSON.parse(fs.readFileSync(path.join(runDir, 'perf-summary.json'), 'utf8'));
  assert.equal(s.schema, 'anye2e.perf/1');
  assert.equal(s.specs['e2e/specs/a.spec.ts'].requests, 2);
});
