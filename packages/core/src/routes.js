'use strict';
const { spawnSync } = require('child_process');
const { DependencyError } = require('./errors');

/** Converts one entry of Laravel's "route:list --json" into an AnyE2E route, finding the controller file through PSR-4. */
function fromLaravel(r, cwd) {
  const { classFile } = require('./imports/php');
  const cls = r.action && r.action !== 'Closure' ? r.action.split('@')[0] : null;
  return {
    name: r.name || null,
    uri: `/${String(r.uri).replace(/^\/+/, '')}`,
    methods: r.method.split('|').filter((m) => m !== 'HEAD'),
    file: cls ? classFile(cls, cwd) : null,
  };
}

const cache = new Map();

/** Runs the adapter route command once per process and directory and returns the validated route table. */
async function loadRouteTable(config, cwd = config.cwd) {
  const cmd = config.adapter && config.adapter.routes;
  const key = `${cwd}\0${cmd}`;
  if (!cache.has(key)) cache.set(key, readRouteTable(cmd, cwd));
  return cache.get(key);
}

/** Runs the adapter route command and returns the validated route table. */
function readRouteTable(cmd, cwd) {
  if (!cmd) throw new DependencyError('adapter.routes is not configured in anye2e.config.mjs; set it to the command that prints the route table (see docs/adapter-contract.md)');
  const res = spawnSync(cmd, { cwd, shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (res.status !== 0) throw new DependencyError(`route table command failed (${cmd}): ${(res.stderr || res.stdout || '').trim().split('\n').pop()}`);
  let table;
  try { table = JSON.parse(res.stdout); } catch (_) { throw new DependencyError(`route table command did not print JSON (${cmd})`); }
  if (!Array.isArray(table)) throw new DependencyError(`route table must be a JSON array (${cmd})`);
  return table.map((r) => (typeof r.method === 'string' && 'action' in r ? fromLaravel(r, cwd) : { name: r.name || null, uri: String(r.uri), methods: [].concat(r.methods || []), file: r.file || null }));
}

module.exports = { loadRouteTable };
