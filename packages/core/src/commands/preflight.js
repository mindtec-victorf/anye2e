'use strict';
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('util');
const { preflight, dismiss, DEFAULT_HOURS } = require('../preflight');
const { loadConfig, CONFIG_FILE } = require('../config');

/** Prints the pending installation checks, or silences one for the session with --dismiss. */
async function run(argv) {
  const { values } = parseArgs({ args: argv, options: { json: { type: 'boolean' }, dismiss: { type: 'string' }, hours: { type: 'string' } } });
  const cwd = process.cwd();
  const config = fs.existsSync(path.join(cwd, CONFIG_FILE)) ? await loadConfig(cwd) : null;
  const outDir = config ? config.outDir : '.anye2e';
  if (values.dismiss) {
    const until = dismiss(cwd, values.dismiss, { hours: Number(values.hours || DEFAULT_HOURS), outDir });
    process.stdout.write(`${values.dismiss} dismissed until ${until}\n`);
    return 0;
  }
  const checks = preflight(cwd, { config, outDir });
  const pending = checks.filter((c) => !c.ok && !c.dismissed);
  if (values.json) {
    process.stdout.write(`${JSON.stringify({ schema: 'anye2e.preflight/1', checks })}\n`);
    return pending.length ? 1 : 0;
  }
  for (const c of checks) {
    const level = c.ok ? 'ok' : c.dismissed ? 'dismissed' : 'pending';
    process.stdout.write(`${level.padEnd(9)} ${c.id}${c.ok ? '' : ` — ${c.message}`}\n`);
    if (!c.ok && !c.dismissed) process.stdout.write(`          install: ${c.fix}\n          not now: npx anye2e preflight --dismiss ${c.id}\n`);
  }
  return pending.length ? 1 : 0;
}

module.exports = { run };
