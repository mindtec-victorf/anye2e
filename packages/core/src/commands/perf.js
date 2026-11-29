'use strict';
const path = require('path');
const { parseArgs } = require('util');
const { loadConfig } = require('../config');
const { acceptBaseline } = require('../perf');

/** Accepts pending performance baselines after an expected regression. */
async function run(argv) {
  const [sub, ...rest] = argv;
  if (sub !== 'accept') { process.stderr.write('usage: anye2e perf accept [--spec <path>]\n'); return 2; }
  const { values } = parseArgs({ args: rest, options: { spec: { type: 'string' } } });
  const config = await loadConfig(process.cwd());
  const accepted = acceptBaseline({ baselineDir: path.join(config.cwd, config.outDir, 'baseline'), spec: values.spec });
  process.stdout.write(accepted.length ? `accepted baseline: ${accepted.join(', ')}\n` : 'no pending baseline\n');
  return 0;
}

module.exports = { run };
