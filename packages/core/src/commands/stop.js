'use strict';
const path = require('path');
const { parseArgs } = require('util');
const { loadConfig } = require('../config');
const { createEvents } = require('../events');
const { runDirOf, stateOf } = require('./status');

/** Stops the latest run, or a given run, while it is still running. */
async function run(argv) {
  const { values } = parseArgs({ args: argv, options: { run: { type: 'string' } } });
  const config = await loadConfig(process.cwd());
  const runDir = runDirOf(config, values.run);
  if (!runDir) { process.stderr.write('anye2e: no run found\n'); return 1; }
  const s = stateOf(runDir);
  if (s.state !== 'running') { process.stdout.write(`run ${s.id} is not running (${s.state})\n`); return 0; }
  createEvents(path.join(runDir, 'events.ndjson'))('stop_requested', { by: process.pid });
  process.kill(s.pid, 'SIGTERM');
  process.stdout.write(`stopping run ${s.id}\n`);
  return 0;
}

module.exports = { run };
