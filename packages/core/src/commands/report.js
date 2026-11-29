'use strict';
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('util');
const { loadConfig } = require('../config');
const { writeReport } = require('../report');

/** Regenerates the HTML report of the latest run or of a given run. */
async function run(argv) {
  const { values } = parseArgs({ args: argv, options: { run: { type: 'string' } } });
  const config = await loadConfig(process.cwd());
  const runs = path.join(config.cwd, config.outDir, 'runs');
  const latest = path.join(runs, 'latest');
  const id = values.run || (fs.existsSync(latest) ? fs.readFileSync(latest, 'utf8').trim() : null);
  if (!id || !fs.existsSync(path.join(runs, id, 'results.json'))) { process.stderr.write('anye2e: no run found; run "npx anye2e run" first\n'); return 1; }
  process.stdout.write(`${path.relative(config.cwd, writeReport(path.join(runs, id)))}\n`);
  return 0;
}

module.exports = { run };
