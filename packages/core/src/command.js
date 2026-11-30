'use strict';
const { AnyE2EError } = require('./errors');

/** Returns the file, arguments and options to spawn a command on this platform; on Windows it runs through cmd.exe so .cmd shims resolve, with every argument quoted so spaces and shell characters stay inside it. */
function commandFor(cmd, args, platform = process.platform) {
  if (platform !== 'win32') return [cmd, args, {}];
  const bad = args.find((a) => a.includes('"'));
  if (bad !== undefined) throw new AnyE2EError(`cannot pass an argument with a double quote to ${cmd} on Windows: ${bad}`, 1);
  return [[cmd, ...args.map((a) => `"${a}"`)].join(' '), [], { shell: true }];
}

module.exports = { commandFor };
