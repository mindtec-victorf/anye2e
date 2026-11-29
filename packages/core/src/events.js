'use strict';
const fs = require('fs');

/** Creates an emitter that appends one JSON line per step to the run's event log. */
function createEvents(file, startedAtMs = Date.now()) {
  return (stage, data = {}) => {
    const e = { ts: new Date().toISOString(), elapsedMs: Date.now() - startedAtMs, stage, ...data };
    fs.appendFileSync(file, `${JSON.stringify(e)}\n`);
    return e;
  };
}

/** Reads every event of a run log, or an empty list when it does not exist. */
function readEvents(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

/** Tells whether a process id belongs to a running process. */
function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

/** Folds the events of a run into its current state: stage, progress, running tests and failures. */
function foldState(events) {
  const s = { schema: 'anye2e.state/1', id: null, state: 'running', stage: null, pid: null, policy: null, startedAt: null, updatedAt: null, total: 0, done: 0, passed: 0, failed: 0, skipped: 0, current: [], failures: [], result: null };
  const running = new Map();
  for (const e of events) {
    s.stage = e.stage;
    s.updatedAt = e.ts || s.updatedAt;
    if (e.stage === 'run') Object.assign(s, { id: e.id, pid: e.pid, startedAt: e.ts });
    if (e.stage === 'plan') Object.assign(s, { policy: e.policy, total: e.selected });
    if (e.stage === 'suite') s.total = e.total;
    if (e.stage === 'test_begin') running.set(`${e.spec}\0${e.title}`, { spec: e.spec, title: e.title });
    if (e.stage === 'test_end') {
      running.delete(`${e.spec}\0${e.title}`);
      s.done += 1;
      if (e.status === 'passed') s.passed += 1;
      else if (e.status === 'skipped') s.skipped += 1;
      else { s.failed += 1; s.failures.push({ spec: e.spec, title: e.title, error: e.error || null }); }
    }
    if (e.stage === 'done') {
      s.state = e.stopped ? 'stopped' : e.ok ? 'passed' : 'failed';
      s.result = e;
    }
  }
  s.current = [...running.values()];
  return s;
}

module.exports = { createEvents, readEvents, foldState, alive };
