'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { startApp } = require('./support/pw');
const { e2eProject } = require('./support/e2eproject');
const { restoreEnv } = require('./support/env');

const FAKE_BIN = path.join(__dirname, 'fixtures/bin');
let app;
test.before(async () => { app = await startApp(); });
test.after(() => app.stop());

test('full lifecycle: init, map, full proof, affected run, report and verify', () => {
  const p = e2eProject(app.baseURL, { specs: { 'e2e/requirements.yaml': 'requirements:\n  - { id: T1-R1, title: Lists benefits, files: [app/Http/Controllers/Benefit*.php] }\n' } });
  const log = path.join(path.dirname(p.dir), `gh-${path.basename(p.dir)}.jsonl`);
  const statusFile = path.join(path.dirname(p.dir), `status-${path.basename(p.dir)}.json`);
  const saved = { ...process.env };
  Object.assign(process.env, { PATH: `${FAKE_BIN}${path.delimiter}${process.env.PATH}`, FAKE_GH_LOG: log, FAKE_GH_STATUS: statusFile });
  try {
    const init = p.cli('init');
    assert.equal(init.status, 0, init.stderr);
    assert.match(init.stdout, /kept anye2e\.config\.mjs/);
    assert.equal(p.cli('map').status, 0);
    p.commit('suite');

    const full = p.cli('run', '--all');
    assert.equal(full.status, 0, full.stdout + full.stderr);
    assert.match(full.stdout, /status anye2e\/full: success/);
    const posted = fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).find((c) => c[1] && c[1].includes('/statuses/'));
    const sha = posted[1].split('/').pop();
    assert.equal(sha, p.git('rev-parse', 'HEAD').trim());

    fs.appendFileSync(path.join(p.dir, 'app/Http/Controllers/BenefitController.php'), '\n');
    const affected = p.cli('run', '--event', 'manual', '--base', 'base');
    assert.equal(affected.status, 0, affected.stdout + affected.stderr);
    const results = JSON.parse(fs.readFileSync(path.join(p.latest(), 'results.json'), 'utf8'));
    assert.deepEqual(results.tests.map((t) => t.spec), ['e2e/specs/benefits.spec.ts', 'e2e/specs/edit.spec.ts', 'e2e/specs/example.spec.ts']);
    assert.deepEqual(results.selection.reasons['e2e/specs/example.spec.ts'], ['spec-changed', 'touches:e2e/specs/example.spec.ts']);
    assert.equal(results.run.policy, 'affected');

    assert.equal(p.cli('map', '--check').status, 0);
    assert.equal(p.git('ls-files', '.anye2e').trim(), '');
    assert.equal(p.cli('report').status, 0);
    assert.ok(fs.existsSync(path.join(p.latest(), 'index.html')));

    fs.writeFileSync(statusFile, JSON.stringify({ statuses: [{ context: 'anye2e/full', state: 'success', description: '2/2 passed' }] }));
    const verify = p.cli('verify', '--sha', sha);
    assert.equal(verify.status, 0, verify.stdout + verify.stderr);
  } finally {
    restoreEnv(saved);
  }
});
