'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const { startApp, runFixtureSpecs, resultsByTitle } = require('./support/pw');

let app;
test.before(async () => { app = await startApp(); });
test.after(() => app.stop());

test('fixtures pass against the fixture app in basic mode', () => {
  const run = runFixtureSpecs({ baseURL: app.baseURL });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  const r = resultsByTitle(run.report);
  assert.equal(r['capture attaches in the current mode'].attachments.filter((a) => a.name.startsWith('capture:')).length, 0);
  const ledger = fs.readFileSync(run.ledger, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(ledger.map((l) => l.model), ['Benefit']);
  assert.ok(ledger[0].id > 0);
});

test('capture attaches a screenshot in medium mode', () => {
  const run = runFixtureSpecs({ baseURL: app.baseURL, mode: 'medium', grep: 'capture' });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  const att = resultsByTitle(run.report)['capture attaches in the current mode'].attachments.find((a) => a.name === 'capture:list before');
  assert.ok(att && fs.existsSync(att.path));
});

test('perf attachment lists requests with ttfb and server-timing', () => {
  const run = runFixtureSpecs({ baseURL: app.baseURL, grep: 'perf records' });
  const att = resultsByTitle(run.report)['perf records requests'].attachments.find((a) => a.name === 'anye2e-perf');
  const perf = JSON.parse(Buffer.from(att.body, 'base64').toString('utf8'));
  const doc = perf.requests.find((r) => r.url.endsWith('/benefits'));
  assert.equal(doc.status, 200);
  assert.equal(doc.method, 'GET');
  assert.ok(doc.ttfbMs >= 0);
  assert.deepEqual(doc.serverTiming, [{ name: 'app', dur: 12.5, desc: '' }, { name: 'db', dur: 3, desc: 'queries=4' }]);
  assert.ok(perf.requests.some((r) => r.url.endsWith('/pixel.png')));
  assert.ok(Array.isArray(perf.pages) && perf.pages.length >= 1);
  assert.ok(perf.pages[0].ttfbMs >= 0);
});

test('data.create refuses when data is ui', () => {
  const run = runFixtureSpecs({ baseURL: app.baseURL, data: 'ui', grep: 'data.create' });
  assert.notEqual(run.status, 0);
  assert.match(run.stdout, /data\.create is unavailable when data is 'ui'; create the record through the screen/);
});

test('requests that finish while the test ends do not fail it', () => {
  const run = runFixtureSpecs({ baseURL: app.baseURL, specs: 'test/fixtures/pw/late.spec.js' });
  assert.equal(run.status, 0, run.stdout + run.stderr);
});

test('a failing test gets a blurred screenshot with the project blur rules', () => {
  const run = runFixtureSpecs({ baseURL: app.baseURL, specs: 'test/fixtures/pw/failure.spec.js', extraContext: { blur: { patterns: ['\b\d{5}-\d\b'] } } });
  assert.notEqual(run.status, 0);
  const shot = resultsByTitle(run.report)['fails with personal data on screen'].attachments.find((a) => a.name === 'screenshot');
  assert.ok(shot && fs.existsSync(shot.path), 'failure screenshot attached');
});
