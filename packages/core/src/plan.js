'use strict';
const { resolveEvent, policyFor } = require('./event');
const { changedFiles, refExists } = require('./git');
const { discoverSpecs } = require('./specs');
const { readMap, readMapAt, readCurated, mergeMaps, checkMap, refreshMap, currentMap, unresolvedRoutes } = require('./map');
const { loadRouteTable } = require('./routes');
const { selectSpecs, everything } = require('./select');
const { DependencyError } = require('./errors');

/** Resolves the event, policy and spec selection of a run, refreshing a stale impact map when asked to write. With `impact.curated` set, the curated part the command prints for the current code joins the map, so files the stored map has not seen yet select their specs; a failing command selects every spec. */
async function planRun(config, { event: flag, base, all = false, write = false, requirements = [] } = {}) {
  const cwd = config.cwd;
  const event = resolveEvent({ flag, base, env: process.env, refExists: (r) => refExists(r, cwd) });
  const policy = all ? 'all' : policyFor(config, event);
  let specs = discoverSpecs(cwd, config.specs);
  let map = null;
  let mapStatus = { fresh: false, missing: true, changed: [], refreshed: false };
  let routesError = null;
  let curatedError = null;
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
      if (config.impact.curated) {
        try { map = mergeMaps(map, { inputs: map.inputs, generated: {}, curated: readCurated(config) }); }
        catch (e) { if (!(e instanceof DependencyError)) throw e; curatedError = e.message; }
      }
    }
  }
  const changes = policy === 'all' ? { ok: true, files: [] } : changedFiles(event.base, cwd);
  const selection = routesError ? everything(specs, 'route-table-unavailable') : curatedError ? everything(specs, 'curated-map-unavailable') : selectSpecs({ policy, changes, map, specs, config, requirements });
  return { event, policy, specs, changes, mapStatus, selection, routesError, curatedError };
}

module.exports = { planRun };
