'use strict';
const { parseArgs } = require('util');
const { loadConfig } = require('../config');
const { verifyStatus } = require('../status');
const { headSha } = require('../git');

/** Exits 0 when a SHA carries a passing full-suite status, 1 otherwise. */
async function run(argv) {
  const { values } = parseArgs({ args: argv, options: { sha: { type: 'string' } } });
  const config = await loadConfig(process.cwd());
  const sha = !values.sha || values.sha === 'HEAD' ? headSha(config.cwd) : values.sha;
  const res = verifyStatus({ sha, context: config.status.context, cwd: config.cwd });
  if (res.ok) { process.stdout.write(`${config.status.context} passed on ${sha.slice(0, 7)}: ${res.description || ''}\n`); return 0; }
  process.stdout.write(`no passing ${config.status.context} status for ${sha.slice(0, 7)}; run: npx anye2e run --all\n`);
  return 1;
}

module.exports = { run };
