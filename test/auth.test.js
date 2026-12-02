'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { tmpDir } = require('./support/tmp');
const { startApp, runFixtureSpecs } = require('./support/pw');
const { restoreEnv } = require('./support/env');
const { DEFAULTS } = require('../packages/core/src/config');
const { prepareSessions } = require('../packages/core/src/auth');
const { AuthError } = require('../packages/core/src/errors');

const FAKE_BIN = path.join(__dirname, 'fixtures/bin');
let app;
test.before(async () => { app = await startApp(); });
test.after(() => app.stop());

/** Builds a config for the fixture app with the given auth settings. */
function config(auth, extra = {}) {
  return { ...DEFAULTS, baseURL: app.baseURL, profiles: { admin: { user: 'admin' }, operator: { user: 'operator' } }, auth: { ...DEFAULTS.auth, ...auth }, ...extra };
}

/** Runs prepareSessions with the fake anysso on PATH and a given mode. */
async function withFakeAnysso(mode, cfg, env = {}) {
  const home = tmpDir();
  const args = path.join(tmpDir(), 'args.jsonl');
  const saved = { ...process.env };
  Object.assign(process.env, { PATH: `${FAKE_BIN}${path.delimiter}${process.env.PATH}`, FAKE_ANYSSO_MODE: mode, FAKE_ANYSSO_HOME: home, FAKE_ANYSSO_ARGS: args, ...env });
  const outDir = tmpDir();
  try {
    return { sessions: await prepareSessions(cfg, { outDir }), home, outDir, args: () => fs.readFileSync(args, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) };
  } finally {
    restoreEnv(saved);
  }
}

test('app provider stores storage state per profile', async () => {
  process.env.ANYE2E_TOKEN = 'secret';
  const outDir = tmpDir();
  const sessions = await prepareSessions(config({ provider: 'app' }), { outDir });
  const state = JSON.parse(fs.readFileSync(sessions.admin.storageState, 'utf8'));
  assert.equal(state.cookies.find((c) => c.name === 'session').value.startsWith('user-'), true);
  assert.equal(sessions.admin.initScript, null);
  assert.ok(fs.existsSync(path.join(outDir, 'sessions.json')));
});

test('app provider fails clearly without a valid token', async () => {
  process.env.ANYE2E_TOKEN = 'wrong';
  await assert.rejects(prepareSessions(config({ provider: 'app' }), { outDir: tmpDir() }), (e) => e instanceof AuthError && /HTTP 401/.test(e.message));
  process.env.ANYE2E_TOKEN = 'secret';
});

test('anysso provider uses files in place', async () => {
  const r = await withFakeAnysso('ok-cookie', config({ provider: 'anysso' }));
  assert.equal(r.sessions.admin.storageState, path.join(r.home, 'sessions/localhost/admin/state.json'));
  assert.equal(r.sessions.admin.initScript, null);
  assert.deepEqual(fs.readdirSync(r.outDir), ['sessions.json']);
});

test('anysso storage kind sets initScript', async () => {
  const r = await withFakeAnysso('ok-storage', config({ provider: 'anysso' }));
  assert.equal(r.sessions.operator.initScript, path.join(r.home, 'sessions/localhost/operator/init.js'));
});

test('anysso storage kind keeps the bearer token of each profile', async () => {
  const r = await withFakeAnysso('ok-storage', config({ provider: 'anysso' }));
  assert.equal(r.sessions.admin.authorization, 'Bearer jwt-admin');
  assert.ok(r.args().some((a) => a[0] === 'export' && a.includes('--format') && a.includes('token') && a.includes('admin')));
});

test('anysso cookie kind keeps no bearer token and never exports', async () => {
  const r = await withFakeAnysso('ok-cookie', config({ provider: 'anysso' }));
  assert.equal(r.sessions.admin.authorization, null);
  assert.ok(r.args().every((a) => a[0] !== 'export'));
});

test('anysso failure raises AuthError with reason and hints', async () => {
  await assert.rejects(withFakeAnysso('fail', config({ provider: 'anysso' })), (e) => e instanceof AuthError && e.reason === 'route_landed_on_login' && e.hints[0] === 'check the test login route');
});

test('anysso schema mismatch raises AuthError', async () => {
  await assert.rejects(withFakeAnysso('badschema', config({ provider: 'anysso' })), (e) => e instanceof AuthError && /anysso\.login\/1/.test(e.message));
});

test('anysso config path is forwarded with --config', async () => {
  const r = await withFakeAnysso('ok-cookie', config({ provider: 'anysso', anyssoConfig: '/etc/acme/sites.json' }));
  assert.deepEqual(r.args().find((a) => a.includes('admin')), ['login', app.baseURL, '--user', 'admin', '--json', '--config', '/etc/acme/sites.json']);
});

test('ANYSSO_CONFIG env is forwarded when the config has no path', async () => {
  const r = await withFakeAnysso('ok-cookie', config({ provider: 'anysso' }), { ANYSSO_CONFIG: '/home/x/sites.json' });
  assert.ok(r.args()[0].includes('/home/x/sites.json'));
});

test('no profiles means no sessions', async () => {
  assert.deepEqual(await prepareSessions({ ...config({ provider: 'app' }), profiles: {} }, { outDir: tmpDir() }), {});
});

test('specs run with the profile session', async () => {
  process.env.ANYE2E_TOKEN = 'secret';
  const outDir = tmpDir();
  await prepareSessions(config({ provider: 'app' }), { outDir });
  const run = runFixtureSpecs({ baseURL: app.baseURL, specs: 'test/fixtures/pw/auth.spec.js', extraContext: { sessionsFile: path.join(outDir, 'sessions.json') } });
  assert.equal(run.status, 0, run.stdout + run.stderr);
});

test('data.create sends the bearer token of an anysso storage profile', async () => {
  const r = await withFakeAnysso('ok-storage', config({ provider: 'anysso' }));
  const run = runFixtureSpecs({ baseURL: app.baseURL, specs: 'test/fixtures/pw/auth.spec.js', grep: 'data.create', extraContext: { sessionsFile: path.join(r.outDir, 'sessions.json') }, env: { EXPECT_BY: '^Bearer jwt-admin$' } });
  assert.equal(run.status, 0, run.stdout + run.stderr);
});

test('a missing login route explains how to log in instead', async () => {
  const http = require('http');
  const server = http.createServer((req, res) => { res.writeHead(404); res.end(); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const cfg = { ...config({ provider: 'app' }), baseURL: `http://127.0.0.1:${server.address().port}` };
    await assert.rejects(prepareSessions(cfg, { outDir: tmpDir() }), (e) => e instanceof AuthError && /login route \/_anye2e\/login does not exist/.test(e.message) && /npx anye2e preflight/.test(e.message) && /anysso/.test(e.message));
  } finally {
    server.close();
  }
});
