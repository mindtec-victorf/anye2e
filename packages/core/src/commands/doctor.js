'use strict';
const { parseArgs } = require('util');
const { loadConfig } = require('../config');
const { environmentChecks, adapterChecks } = require('../doctor');

/** Prints environment checks, or adapter conformance checks with --adapter, and exits 1 when any fails. */
async function run(argv) {
  const { values } = parseArgs({ args: argv, options: { adapter: { type: 'boolean' }, env: { type: 'string' } } });
  const config = await loadConfig(process.cwd(), { env: values.env });
  const results = values.adapter ? await adapterChecks(config) : await environmentChecks(config);
  for (const r of results) process.stdout.write(`${r.level.padEnd(4)} ${r.name}${r.detail ? ` — ${r.detail}` : ''}\n`);
  return results.some((r) => r.level === 'fail') ? 1 : 0;
}

module.exports = { run };
