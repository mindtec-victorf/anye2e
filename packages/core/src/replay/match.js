'use strict';

/** The JSON of a value with object keys sorted, so equal inputs written in different key orders compare equal. */
function canonical(value) {
  return JSON.stringify(value, (_k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
}

/** A canonical input without what changes on every send or run: the `idempotencyKey` the screen draws and the port of `http://localhost:<port>`. */
function withoutKey(i) {
  return i == null ? i : i.replace(/,?"idempotencyKey":"[^"]*"/, '').replace(/http:\/\/localhost:\d+/g, 'http://localhost');
}

/** The positions, in order, of a recording's writes: the entries `isWrite` accepts and the SQL statements `sqlWrites` accepts; null when one of those statements has no position. */
function writePositions(recording, isWrite, sqlWrites) {
  const sql = (recording.sql || []).filter(sqlWrites);
  if (sql.some((e) => e.n === undefined)) return null;
  return [...recording.contexts.flat().filter(isWrite).map((e) => e.q), ...sql.map((e) => e.n)].sort((x, y) => x - y);
}

/** Picks the recorded entry that answers key `k` with input `i` and marks it used: among entries of that key and input (ignoring `withoutKey` differences; with none, any entry of the key), the first unused one after the last write used; a read stays between the last write used and the next recorded write, taking the first unused entry of that window or, when all were used, its last one, so it never sees a state the replay has not reached; without such an entry, the last one up to the furthest entry used, else the last. Updates `state.cursor`, `state.lastWrite` and `state.delay` (the longest recorded duration taken). `state.writes` is filled from `writePositions` on first use; when it is null only the first rule applies. */
function take(state, entries, used, k, i, { isWrite, sqlWrites }) {
  const sameKey = entries.filter((e) => e.k === k);
  const sameInput = sameKey.filter((e) => withoutKey(e.i) === withoutKey(i));
  const pool = sameInput.length ? sameInput : sameKey;
  const fresh = pool.filter((e) => !used.has(e) && e.q > state.lastWrite);
  let hit = fresh[0];
  if (state.writes === undefined) state.writes = writePositions(state.recording, isWrite, sqlWrites);
  if (hit && state.writes && sameInput.length && !isWrite(hit)) {
    const next = state.writes.find((q) => q > state.lastWrite) ?? Infinity;
    const window = pool.filter((e) => e.q > state.lastWrite && e.q < next);
    hit = window.find((e) => !used.has(e)) ?? window.at(-1) ?? hit;
  }
  hit ??= pool.filter((e) => e.q <= state.cursor).at(-1) ?? pool.at(-1);
  if (hit) {
    used.add(hit);
    state.cursor = Math.max(state.cursor, hit.q);
    state.delay = Math.max(state.delay, hit.d ?? 0);
    if (isWrite(hit)) state.lastWrite = Math.max(state.lastWrite, hit.q);
  }
  return hit;
}

module.exports = { canonical, withoutKey, writePositions, take };
