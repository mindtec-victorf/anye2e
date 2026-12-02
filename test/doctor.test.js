'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { startApp } = require('./support/pw');
const { e2eProject } = require('./support/e2eproject');

let app;
test.before(async () => { app = await startApp(); });
test.after(() => app.stop());

test('doctor passes on a healthy project', () => {
  const p = e2eProject(app.baseURL);
  p.cli('map');
  p.commit('map');
  const res = p.cli('doctor');
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.match(res.stdout, /ok +node/);
  assert.match(res.stdout, /ok +git hygiene/);
});

test('doctor fails when .anye2e is tracked', () => {
  const p = e2eProject(app.baseURL);
  fs.mkdirSync(path.join(p.dir, '.anye2e'), { recursive: true });
  fs.writeFileSync(path.join(p.dir, '.anye2e/leak.json'), '{}');
  p.git('add', '-f', '.anye2e/leak.json');
  const res = p.cli('doctor');
  assert.equal(res.status, 1);
  assert.match(res.stdout, /fail +git hygiene — .*\.anye2e\/leak\.json/);
});

test('doctor --adapter passes against the fixture app', () => {
  const p = e2eProject(app.baseURL);
  const res = p.cli('doctor', '--adapter');
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.match(res.stdout, /ok +adapter token enforced/);
});

test('doctor --adapter fails when the token is not enforced', async () => {
  const open = await startApp({ FIXTURE_NO_TOKEN: '1' });
  try {
    const p = e2eProject(open.baseURL);
    const res = p.cli('doctor', '--adapter');
    assert.equal(res.status, 1);
    assert.match(res.stdout, /fail +adapter token enforced/);
  } finally {
    open.stop();
  }
});

test('doctor --adapter checks that test routes are absent on the production probe', async () => {
  const prod = await startApp();
  try {
    const p = e2eProject(app.baseURL, { config: `, adapter: { routes: 'node routes.js', productionProbe: ${JSON.stringify(prod.baseURL)} }` });
    const res = p.cli('doctor', '--adapter');
    assert.equal(res.status, 1);
    assert.match(res.stdout, /fail +adapter absent on production probe/);
  } finally {
    prod.stop();
  }
});

test('doctor warns instead of failing when the map was never generated', () => {
  const p = e2eProject(app.baseURL);
  const res = p.cli('doctor');
  assert.equal(res.status, 0, res.stdout);
  assert.match(res.stdout, /warn impact map — no anye2e\.map\.json yet; run "npx anye2e map"/);
});

test('doctor --adapter passes against the Fastify plugin with AnySSO login', async () => {
  const fastify = await startApp({}, 'fastify.js');
  try {
    const p = e2eProject(fastify.baseURL, { config: ", auth: { provider: 'anysso' }" });
    const res = p.cli('doctor', '--adapter');
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.match(res.stdout, /ok +adapter test routes answer with token/);
    assert.match(res.stdout, /ok +adapter token enforced/);
  } finally {
    fastify.stop();
  }
});
