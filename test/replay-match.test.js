'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { canonical, withoutKey, take } = require('../packages/core/src/replay/match');

const WRITES = new Set(['cmd:views.view_update']);
const hooks = { isWrite: (e) => WRITES.has(e.k), sqlWrites: (s) => !/^\s*select\b/i.test(s.q) };
const entry = (q, k, i = '{"key":"v"}') => ({ q, k, i, s: 200, b: String(q) });

/** A recording shaped like views-cores: two reads of the view, the save at 99, then the read after saving. */
function recording(sql) {
  return { contexts: [[entry(41, 'cmd:views.view_get'), entry(94, 'cmd:views.view_get'), entry(99, 'cmd:views.view_update'), entry(101, 'cmd:views.view_get')]], sql };
}
const fresh = (rec) => ({ recording: rec, cursor: 0, lastWrite: 0, delay: 0 });

test('canonical sorts keys and withoutKey drops the idempotency key and the localhost port', () => {
  assert.equal(canonical({ b: 1, a: { d: 2, c: 3 } }), '{"a":{"c":3,"d":2},"b":1}');
  assert.equal(withoutKey('{"a":1,"idempotencyKey":"x","u":"http://localhost:5173/p"}'), '{"a":1,"u":"http://localhost/p"}');
});

test('with SQL positions, a read that ran out of reads before the save repeats the last one instead of seeing the saved state', () => {
  const state = { ...fresh(recording([{ q: 'insert into t values (1)', n: 1, rows: [], rowCount: 1 }])), lastWrite: 1 };
  const entries = state.recording.contexts[0];
  const used = new Set();
  const get = () => take(state, entries, used, 'cmd:views.view_get', '{"key":"v"}', hooks).q;
  assert.deepEqual([get(), get(), get()], [41, 94, 94]);
  assert.equal(take(state, entries, used, 'cmd:views.view_update', '{"key":"v"}', hooks).q, 99);
  assert.equal(get(), 101);
});

test('without SQL positions, the extra read jumps past the unmade save, which is why recordings need them', () => {
  const state = fresh(recording([{ q: 'insert into t values (1)', rows: [], rowCount: 1 }]));
  const entries = state.recording.contexts[0];
  const used = new Set();
  const get = () => take(state, entries, used, 'cmd:views.view_get', '{"key":"v"}', hooks).q;
  assert.deepEqual([get(), get(), get()], [41, 94, 101]);
});
