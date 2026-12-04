'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { startApp } = require('./support/pw');
const { e2eProject } = require('./support/e2eproject');
const { restoreEnv } = require('./support/env');

let app;
test.before(async () => { app = await startApp(); });
test.after(() => app.stop());

/** Reads the results.json of the latest run of a project. */
function results(p) {
  return JSON.parse(fs.readFileSync(path.join(p.latest(), 'results.json'), 'utf8'));
}

test('run --all executes every spec and writes results.json and junit.xml', () => {
  const p = e2eProject(app.baseURL);
  const res = p.cli('run', '--all');
  assert.equal(res.status, 0, res.stdout + res.stderr);
  const r = results(p);
  assert.equal(r.schema, 'anye2e.results/1');
  assert.equal(r.run.policy, 'all');
  assert.equal(r.run.mode, 'basic');
  assert.match(r.run.sha, /^[0-9a-f]{40}$/);
  assert.deepEqual(r.tests.map((t) => [t.spec, t.status]).sort(), [['e2e/specs/benefits.spec.ts', 'passed'], ['e2e/specs/edit.spec.ts', 'passed']]);
  assert.deepEqual(r.tests.find((t) => t.spec === 'e2e/specs/benefits.spec.ts').tags, ['T1-R1']);
  assert.equal(r.tests.find((t) => t.spec === 'e2e/specs/benefits.spec.ts').title, 'lists benefits @T1-R1');
  assert.equal(r.tests[0].profile, 'admin');
  assert.ok(fs.existsSync(path.join(p.latest(), 'junit.xml')));
  assert.ok(fs.existsSync(path.join(p.latest(), 'perf/e2e-specs-benefits-spec-ts.json')));
});

test('arguments after -- go to Playwright Test unchanged', () => {
  const p = e2eProject(app.baseURL);
  const res = p.cli('run', '--all', '--', '--grep', 'lists benefits');
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.deepEqual(results(p).tests.map((t) => t.spec), ['e2e/specs/benefits.spec.ts']);
});

test('affected run executes only the mapped spec', () => {
  const p = e2eProject(app.baseURL, { specs: { 'e2e/specs/edit.spec.ts': "import { test, expect } from 'anye2e';\n\ntest('reports', async ({ page }) => {\n  await page.goto('/benefits');\n  await expect(page.locator('h1')).toHaveText('Benefits');\n});\n" } });
  assert.equal(p.cli('map').status, 0);
  p.commit('map');
  fs.appendFileSync(path.join(p.dir, 'app/Http/Controllers/BenefitController.php'), '\n');
  const res = p.cli('run', '--event', 'manual', '--base', 'base');
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.deepEqual(results(p).tests.map((t) => t.spec), ['e2e/specs/benefits.spec.ts']);
  assert.equal(results(p).run.policy, 'affected');
});

test('stale map is refreshed by run', () => {
  const p = e2eProject(app.baseURL);
  p.cli('map');
  p.commit('map');
  fs.writeFileSync(path.join(p.dir, 'app/Http/Controllers/BenefitController.php'), "<?php\n\nnamespace App\\Http\\Controllers;\n\nuse App\\Http\\Controllers\\ReportController;\n\nclass BenefitController\n{\n}\n");
  const res = p.cli('run', '--event', 'manual', '--base', 'base');
  assert.match(res.stdout, /anye2e\.map\.json refreshed/);
  assert.equal(p.cli('map', '--check').status, 0);
});

test('empty selection exits 0 with message', () => {
  const p = e2eProject(app.baseURL);
  p.cli('map');
  p.commit('map');
  fs.appendFileSync(path.join(p.dir, 'README.md'), 'more\n');
  const res = p.cli('run', '--event', 'manual', '--base', 'base');
  assert.equal(res.status, 0);
  assert.match(res.stdout, /no specs selected/);
});

test('medium mode records captures with paths relative to the run', () => {
  const p = e2eProject(app.baseURL);
  const res = p.cli('run', '--all', '--mode', 'medium');
  assert.equal(res.status, 0, res.stdout + res.stderr);
  const cap = results(p).tests.find((t) => t.spec === 'e2e/specs/benefits.spec.ts').captures[0];
  assert.equal(cap.label, 'list');
  assert.ok(!path.isAbsolute(cap.path));
  assert.ok(fs.existsSync(path.join(p.latest(), cap.path)));
});

test('full mode records video and har', () => {
  const p = e2eProject(app.baseURL);
  assert.equal(p.cli('run', '--all', '--mode', 'full').status, 0);
  const t = results(p).tests[0];
  assert.ok(t.video && fs.existsSync(path.join(p.latest(), t.video)));
  assert.ok(t.har && fs.existsSync(path.join(p.latest(), t.har)));
});

test('network replay serves recorded responses without a live api', async () => {
  const live = await startApp();
  const p = e2eProject(live.baseURL, { config: ", profiles: {}, network: { replay: '.anye2e/network' }" });
  try {
    assert.equal(p.cli('run', '--all', '--record-network').status, 0);
  } finally {
    live.stop();
  }
  await new Promise((r) => setTimeout(r, 200));
  const res = p.cli('run', '--all');
  assert.equal(res.status, 0, res.stdout + res.stderr);
});

test('failing spec exits 1', () => {
  const p = e2eProject(app.baseURL, { specs: { 'e2e/specs/broken.spec.ts': "import { test, expect } from 'anye2e';\n\ntest('broken', async ({ visit, page }) => {\n  await visit('benefits.index');\n  await expect(page.locator('h1')).toHaveText('Nope', { timeout: 500 });\n});\n" } });
  const res = p.cli('run', '--all');
  assert.equal(res.status, 1);
  const broken = results(p).tests.find((t) => t.spec === 'e2e/specs/broken.spec.ts');
  assert.equal(broken.status, 'failed');
  assert.match(broken.error, /Nope/);
});

test('host outside allowlist exits 4 before spawning playwright', () => {
  const p = e2eProject('https://acme.com');
  const res = p.cli('run', '--all');
  assert.equal(res.status, 4);
  assert.ok(!fs.existsSync(path.join(p.dir, '.anye2e/runs')));
});

test('run evaluates performance and fails on budget when configured', () => {
  const p = e2eProject(app.baseURL, { config: ", perf: { budgets: { queries: 1 }, failOnBudget: true }" });
  const res = p.cli('run', '--all');
  assert.equal(res.status, 1);
  assert.match(res.stdout, /perf budget: .* queries 4 > 1/);
  assert.ok(fs.existsSync(path.join(p.latest(), 'perf-summary.json')));
  assert.ok(fs.existsSync(path.join(p.dir, '.anye2e/baseline')));
});

test('run writes the requirements matrix and applies the gate', () => {
  const p = e2eProject(app.baseURL, {
    config: ", requirements: { file: 'e2e/requirements.yaml', unitReports: ['reports/*.xml'], gate: 'every-requirement-has-passing-e2e' }",
    specs: {
      'e2e/requirements.yaml': 'requirements:\n  - { id: T1-R1, title: Lists benefits }\n  - { id: T1-R9, title: Not covered }\n',
      'reports/unit.xml': '<testsuites><testsuite><testcase name="test_lists_T1_R1" classname="BenefitTest"/></testsuite></testsuites>',
    },
  });
  const res = p.cli('run', '--all');
  assert.equal(res.status, 1);
  assert.match(res.stdout, /requirements without passing e2e: T1-R9/);
  const m = JSON.parse(fs.readFileSync(path.join(p.latest(), 'requirements.json'), 'utf8'));
  assert.deepEqual(m.requirements.map((r) => [r.id, r.e2e.status, r.unit.status]), [['T1-R1', 'passed', 'passed'], ['T1-R9', 'missing', 'missing']]);
});

test('full passing run publishes the commit status; dirty tree skips it', () => {
  const p = e2eProject(app.baseURL);
  const log = path.join(p.dir, '..', `gh-${path.basename(p.dir)}.jsonl`);
  const env = { PATH: `${path.join(__dirname, 'fixtures/bin')}${path.delimiter}${process.env.PATH}`, FAKE_GH_LOG: log };
  const saved = { ...process.env };
  Object.assign(process.env, env);
  try {
    const res = p.cli('run', '--all');
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.match(res.stdout, /status anye2e\/full: success/);
    const calls = fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.ok(calls.some((c) => c[1] && c[1].includes('/statuses/') && c.includes('state=success')));
    fs.appendFileSync(path.join(p.dir, 'README.md'), 'dirty\n');
    assert.match(p.cli('run', '--all').stdout, /uncommitted changes: status not published/);
  } finally {
    restoreEnv(saved);
  }
});

test('traces never contain the adapter token', () => {
  const p = e2eProject(app.baseURL, { specs: { 'e2e/specs/data.spec.ts': "import { test } from 'anye2e';\n\ntest('creates', async ({ data }) => {\n  await data.create('Benefit', { name: 'x' });\n});\n" } });
  assert.equal(p.cli('run', '--all', '--mode', 'full').status, 0);
  const zips = fs.readdirSync(p.latest(), { recursive: true }).filter((f) => path.basename(f) === 'trace.zip').map((f) => path.join(p.latest(), f));
  assert.ok(zips.length >= 1);
  for (const z of zips) {
    const [cmd, args] = process.platform === 'win32' ? [path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-xOf', z]] : ['unzip', ['-p', z]];
    const res = require('child_process').spawnSync(cmd, args, { encoding: 'latin1', maxBuffer: 256 * 1024 * 1024 });
    assert.equal(res.status, 0, res.stderr);
    assert.ok(!res.stdout.includes('secret'), `token found in ${z}`);
  }
});

test('run stops early with a clear message when the app is not reachable', () => {
  const p = e2eProject('http://127.0.0.1:9');
  const res = p.cli('run', '--all');
  assert.equal(res.status, 3);
  assert.match(res.stderr, /application is not reachable at http:\/\/127\.0\.0\.1:9.*start it/);
});

test('run keeps going when the route table is unavailable and says why', () => {
  const p = e2eProject(app.baseURL, {
    config: ", adapter: { routes: 'node -e \"process.exit(1)\"' }",
    specs: {
      'e2e/specs/benefits.spec.ts': "import { test, expect } from 'anye2e';\n\ntest('lists', async ({ page }) => {\n  await page.goto('/benefits');\n  await expect(page.locator('h1')).toHaveText('Benefits');\n});\n",
      'e2e/specs/edit.spec.ts': "import { test, expect } from 'anye2e';\n\ntest('edits', async ({ page }) => {\n  await page.goto('/benefits/3/edit');\n  await expect(page.locator('h1')).toHaveText('Edit 3');\n});\n",
    },
  });
  const res = p.cli('run', '--event', 'manual', '--base', 'base');
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.match(res.stdout, /route table unavailable .*; running every spec/);
  assert.equal(results(p).selection.why, 'route-table-unavailable');
});

test('run prints pending preflight checks and stays quiet once dismissed', () => {
  const p = e2eProject(app.baseURL, { specs: { artisan: '' } });
  const first = p.cli('run', '--all');
  assert.match(first.stdout, /preflight: laravel-adapter pending — composer config repositories\.anye2e git .* && composer require --dev anye2e\/laravel:\^1\.1 /);
  p.cli('preflight', '--dismiss', 'laravel-adapter');
  assert.doesNotMatch(p.cli('run', '--all').stdout, /preflight:/);
});
