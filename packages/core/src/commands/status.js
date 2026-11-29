'use strict';
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('util');
const { loadConfig } = require('../config');
const { readEvents, foldState, alive } = require('../events');

/** Resolves the directory of the latest run or of a given run id. */
function runDirOf(config, id) {
  const runs = path.join(config.cwd, config.outDir, 'runs');
  const latest = path.join(runs, 'latest');
  const runId = id || (fs.existsSync(latest) ? fs.readFileSync(latest, 'utf8').trim() : null);
  return runId && fs.existsSync(path.join(runs, runId, 'events.ndjson')) ? path.join(runs, runId) : null;
}

/** Reads the state of a run from its event log, marking it interrupted when its process died without finishing. */
function stateOf(runDir) {
  const s = foldState(readEvents(path.join(runDir, 'events.ndjson')));
  if (s.state === 'running' && s.pid && !alive(s.pid)) s.state = 'interrupted';
  return s;
}

/** Prints the state of the latest run: stage, progress, running tests and failures. */
async function run(argv) {
  const { values } = parseArgs({ args: argv, options: { run: { type: 'string' }, json: { type: 'boolean' } } });
  const config = await loadConfig(process.cwd());
  const runDir = runDirOf(config, values.run);
  if (!runDir) { process.stderr.write('anye2e: no run found; run "npx anye2e run" first\n'); return 1; }
  const s = stateOf(runDir);
  if (values.json) { process.stdout.write(`${JSON.stringify(s)}\n`); return 0; }
  process.stdout.write(`${s.state} ${s.id} · stage ${s.stage} · ${s.done}/${s.total} done · ${s.passed} passed · ${s.failed} failed\n`);
  for (const c of s.current) process.stdout.write(`  running  ${c.spec} › ${c.title}\n`);
  for (const f of s.failures) process.stdout.write(`  failed   ${f.spec} › ${f.title}${f.error ? ` — ${f.error.split('\n')[0]}` : ''}\n`);
  return 0;
}

module.exports = { run, runDirOf, stateOf };
