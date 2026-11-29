'use strict';
const { parseArgs } = require('util');
const { initProject } = require('../init');

/** Scaffolds AnyE2E in the current project. */
async function run(argv) {
  const { values } = parseArgs({ args: argv, options: { 'run-on': { type: 'string' }, hook: { type: 'boolean' } } });
  const runOn = values['run-on'] || 'local';
  if (!['local', 'ci'].includes(runOn)) { process.stderr.write('anye2e: --run-on must be local or ci\n'); return 2; }
  initProject(process.cwd(), { runOn, hook: values.hook });
  return 0;
}

module.exports = { run };
