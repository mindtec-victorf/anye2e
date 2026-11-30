'use strict';
const { resolveEvent, policyFor } = require('./event');
const { changedFiles, refExists } = require('./git');
const { discoverSpecs } = require('./specs');
const { readMap, readMapAt, mergeMaps, checkMap, refreshMap, currentMap, unresolvedRoutes } = require('./map');
const { loadRouteTable } = require('./routes');
const { selectSpecs, everything } = require('./select');
const { DependencyError } = require('./errors');

/** Resolves the event, policy and spec selection of a run, refreshing a stale impact map when asked to write. */
async function planRun(config, { event: flag, base, all = false, write = false, requirements = [] } = {}) {
  const cwd = config.cwd;
  const event = resolveEvent({ flag, base, env: process.env, refExists: (r) => refExists(r, cwd) });
  const policy = all ? 'all' : policyFor(config, event);
  let specs = discoverSpecs(cwd, config.specs);
  let map = null;
  let mapStatus = { fresh: false, missing: true, changed: [], refreshed: false };
  let routesError = null;
  if (policy !== 'all') {
    try {
      if (config.adapter.routes) await loadRouteTable(config);
      mapStatus = { ...(await checkMap(config)), refreshed: false };
    } catch (e) {
      if (!(e instanceof DependencyError)) throw e;
      routesError = e.message;
      mapStatus = { fresh: false, missing: true, changed: [], refreshed: false };
    }
    if (!mapStatus.missing) {
      const routes = await loadRouteTable(config);
      const unresolved = unresolvedRoutes(specs, routes);
      specs = specs.map((s) => (unresolved[s.file] ? { ...s, dynamic: true } : s));
      const stored = readMap(config);
      let current = stored;
      if (!mapStatus.fresh && write) { current = (await refreshMap(config)).map; mapStatus.refreshed = true; }
      else if (!mapStatus.fresh) current = (await currentMap(config)).map;
      map = mergeMaps(current, stored, readMapAt(config, event.base));
    }
  }
  const changes = policy === 'all' ? { ok: true, files: [] } : changedFiles(event.base, cwd);
  const selection = routesError ? everything(specs, 'route-table-unavailable') : selectSpecs({ policy, changes, map, specs, config, requirements });
  return { event, policy, specs, changes, mapStatus, selection, routesError };
}

module.exports = { planRun };
