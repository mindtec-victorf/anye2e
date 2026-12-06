'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { startApp, runFixtureSpecs } = require('./support/pw');
const { tmpDir } = require('./support/tmp');

test('a spec recorded against the app replays with the app stopped, with tokens and e-mails scrubbed', async () => {
  const app = await startApp();
  const dir = tmpDir();
  const env = { REPLAY_BASE: app.baseURL, REPLAY_DIR: dir };
  let rec;
  try {
    rec = runFixtureSpecs({ baseURL: app.baseURL, specs: 'test/fixtures/pw/replay.spec.js', env: { ...env, REPLAY_RECORD: '1' } });
  } finally {
    app.stop();
  }
  assert.equal(rec.status, 0, rec.stdout + rec.stderr);
  const saved = fs.readFileSync(path.join(dir, 'replay.json'), 'utf8');
  assert.doesNotMatch(saved, /ana@cliente\.com\.br|abc\.def/);
  const play = runFixtureSpecs({ baseURL: app.baseURL, specs: 'test/fixtures/pw/replay.spec.js', env });
  assert.equal(play.status, 0, play.stdout + play.stderr);
});
