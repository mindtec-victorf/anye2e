'use strict';
const { spawnSync } = require('child_process');
const { DependencyError } = require('./errors');

/** Runs the adapter route command and returns the validated route table. */
async function loadRouteTable(config, cwd = config.cwd) {
  const cmd = config.adapter && config.adapter.routes;
  if (!cmd) throw new DependencyError('adapter.routes is not configured in anye2e.config.mjs; set it to the command that prints the route table (see docs/adapter-contract.md)');
  const res = spawnSync(cmd, { cwd, shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (res.status !== 0) throw new DependencyError(`route table command failed (${cmd}): ${(res.stderr || res.stdout || '').trim().split('\n').pop()}`);
  let table;
  try { table = JSON.parse(res.stdout); } catch (_) { throw new DependencyError(`route table command did not print JSON (${cmd})`); }
  if (!Array.isArray(table)) throw new DependencyError(`route table must be a JSON array (${cmd})`);
  return table.map((r) => ({ name: r.name || null, uri: String(r.uri), methods: [].concat(r.methods || []), file: r.file || null }));
}

module.exports = { loadRouteTable };
