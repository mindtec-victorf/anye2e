'use strict';
const { AnyE2EError } = require('./errors');

const COMMANDS = {
  init: () => require('./commands/init'),
  preflight: () => require('./commands/preflight'),
  doctor: () => require('./commands/doctor'),
  map: () => require('./commands/map'),
  impact: () => require('./commands/impact'),
  run: () => { require('./steps'); return require('./commands/run'); },
  perf: () => require('./commands/perf'),
  report: () => require('./commands/report'),
  export: () => require('./commands/export'),
  verify: () => require('./commands/verify'),
  status: () => require('./commands/status'),
  stop: () => require('./commands/stop'),
  requirement: () => require('./commands/requirement'),
  draft: () => require('./commands/draft'),
  recordings: () => require('./commands/recordings'),
};

/** Prints the list of commands. */
function usage() {
  return `Usage: anye2e <command> [options]\n\nCommands:\n${Object.keys(COMMANDS).map((c) => `  ${c}`).join('\n')}\n`;
}

/** Dispatches a CLI invocation to its command and returns the exit code. */
async function main(argv) {
  const [name, ...rest] = argv;
  if (!name || name === '--help' || name === '-h') { process.stdout.write(usage()); return name ? 0 : 2; }
  const load = COMMANDS[name];
  if (!load) { process.stderr.write(`unknown command "${name}"\n${usage()}`); return 2; }
  try {
    return await load().run(rest);
  } catch (e) {
    if (e instanceof AnyE2EError) { process.stderr.write(`anye2e: ${e.message}\n`); return e.exitCode; }
    throw e;
  }
}

module.exports = { main, COMMANDS };
