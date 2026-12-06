'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { replayFixtures, fakeResponse } = require('../packages/core/src/replay');

test('fakeResponse answers like an APIResponse with the recorded status and body', async () => {
  const r = fakeResponse('http://localhost/api/x', 201, '{"id":1}');
  assert.equal(r.status(), 201);
  assert.equal(r.ok(), true);
  assert.deepEqual(await r.json(), { id: 1 });
  assert.equal(r.headers()['content-type'], 'application/json');
  assert.equal(fakeResponse('u', 404, '').ok(), false);
});

test('replayFixtures refuses to record against a host that is not throwaway', () => {
  assert.throws(() => replayFixtures({ record: true, baseURL: 'https://app.example.com', dir: 'x', root: '.', isApi: () => true }), /throwaway/);
});
