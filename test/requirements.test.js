'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { tmpDir } = require('./support/tmp');
const { loadRequirements, buildMatrix, readJunit } = require('../packages/core/src/requirements');
const { ConfigError } = require('../packages/core/src/errors');

const YAML = `requirements:
  - id: T1-R1
    title: Creates a benefit
    files: [app/Benefit*.php]
  - id: T1-R2
    title: Edits a benefit
  - id: T1-R3
    title: Old rule
    status: retired
`;

const E2E = `<?xml version="1.0"?><testsuites><testsuite name="benefits.spec.ts">
<testcase name="creates a benefit @T1-R1" classname="benefits.spec.ts" time="1"></testcase>
<testcase name="edits a benefit @T1-R2" classname="benefits.spec.ts" time="1"><failure message="boom">boom</failure></testcase>
</testsuite></testsuites>`;

const UNIT = `<?xml version="1.0"?><testsuites><testsuite name="Unit">
<testcase name="test_creates_benefit_T1_R1" classname="Tests\\Unit\\BenefitTest"></testcase>
<testcase name="edits [T1-R2]" classname="Tests\\Unit\\BenefitTest"><skipped/></testcase>
</testsuite></testsuites>`;

/** Writes the given files and returns their paths. */
function files(map) {
  const dir = tmpDir(map);
  return Object.fromEntries(Object.keys(map).map((k) => [k, path.join(dir, k)]));
}

test('parses requirements and rejects duplicates', () => {
  const f = files({ 'r.yaml': YAML, 'dup.yaml': 'requirements:\n  - { id: A-1, title: a }\n  - { id: A-1, title: b }\n' });
  assert.equal(loadRequirements(f['r.yaml']).length, 3);
  assert.throws(() => loadRequirements(f['dup.yaml']), (e) => e instanceof ConfigError && /duplicate/.test(e.message));
});

test('rejects ids without ref prefix', () => {
  const f = files({ 'bad.yaml': 'requirements:\n  - { id: R1, title: a }\n' });
  assert.throws(() => loadRequirements(f['bad.yaml']), /<ref>-<rule>/);
});

test('missing requirements file is an empty list', () => {
  assert.deepEqual(loadRequirements('/nonexistent/requirements.yaml'), []);
});

test('reads junit testcases with status', () => {
  const f = files({ 'e2e.xml': E2E });
  assert.deepEqual(readJunit(f['e2e.xml']).map((t) => t.status), ['passed', 'failed']);
});

/** Builds the matrix from the fixtures. */
function matrix({ specs, unit = true, selection = { all: true } } = {}) {
  const f = files({ 'r.yaml': YAML, 'e2e.xml': E2E, 'unit.xml': UNIT });
  return buildMatrix({
    requirements: loadRequirements(f['r.yaml']),
    e2eJunit: f['e2e.xml'],
    unitJunits: unit ? [f['unit.xml']] : [],
    specs: specs || [{ file: 'a', tags: ['T1-R1', 'T1-R2'] }],
    selection,
  });
}

test('retired requirements are excluded from the matrix', () => {
  assert.deepEqual(matrix().requirements.map((r) => r.id), ['T1-R1', 'T1-R2']);
});

test('maps e2e testcases by tag', () => {
  const m = matrix();
  assert.equal(m.requirements[0].e2e.status, 'passed');
  assert.equal(m.requirements[1].e2e.status, 'failed');
});

test('maps unit testcases by name forms', () => {
  const m = matrix();
  assert.equal(m.requirements[0].unit.status, 'passed');
  assert.deepEqual(m.requirements[1].unit.tests, ['Tests\\Unit\\BenefitTest::edits [T1-R2]']);
});

test('missing unit reports make unit status not-run', () => {
  assert.equal(matrix({ unit: false }).requirements[0].unit.status, 'not-run');
});

test('unselected requirement is not-run on affected runs', () => {
  const f = files({ 'r.yaml': YAML, 'e2e.xml': '<testsuites></testsuites>' });
  const m = buildMatrix({ requirements: loadRequirements(f['r.yaml']), e2eJunit: f['e2e.xml'], unitJunits: [], specs: [{ file: 'a', tags: ['T1-R1'] }], selection: { all: false } });
  assert.equal(m.requirements[0].e2e.status, 'not-run');
  assert.equal(m.requirements[1].e2e.status, 'missing');
});

test('gate fails when an active requirement has no passing e2e', () => {
  const m = matrix();
  assert.deepEqual(m.gateFailures, ['T1-R2']);
});

test('invalid yaml names the file and line instead of a raw parser error', () => {
  const f = files({ 'bad.yaml': 'requirements:\n  - id: A-1\n    title: "a "quoted" word"\n' });
  assert.throws(() => loadRequirements(f['bad.yaml']), (e) => e instanceof ConfigError && /bad\.yaml/.test(e.message) && /line 3/.test(e.message));
});
