'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { dependencyClosure } = require('./imports');
const { discoverSpecs } = require('./specs');
const { loadRouteTable } = require('./routes');
const { DependencyError } = require('./errors');

const SCHEMA = 'anye2e.map/1';

/** Sorts the keys of a record and sorts and deduplicates each list. */
function canonicalRecord(record = {}) {
  return Object.fromEntries(Object.keys(record).sort().map((k) => [k, [...new Set(record[k])].sort()]));
}

/** Hashes what determines the generated map: the routes the specs use, their route names and the dependency edges. */
function computeInputs({ specs, routes, generated }) {
  const used = new Set(specs.flatMap((s) => s.routes));
  const payload = {
    routes: routes.filter((r) => used.has(r.name)).map((r) => [r.name, r.uri, r.file]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    specs: specs.map((s) => [s.file, [...s.routes].sort()]).sort((a, b) => a[0].localeCompare(b[0])),
    generated: canonicalRecord(generated),
  };
  return `sha256:${crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex')}`;
}

/** Builds the impact map from the specs, the route table and the previous map's curated entries. */
function buildMap({ specs, routes, cwd, sources, previous }) {
  const byName = new Map(routes.filter((r) => r.name).map((r) => [r.name, r]));
  const generated = {};
  for (const spec of specs) {
    const files = [spec.file];
    for (const name of spec.routes) {
      const route = byName.get(name);
      if (route && route.file && !path.isAbsolute(route.file) && fs.existsSync(path.join(cwd, route.file))) files.push(...dependencyClosure(route.file, { cwd, sources }));
    }
    generated[spec.file] = files;
  }
  const curated = {};
  for (const [spec, files] of Object.entries((previous && previous.curated) || {})) if (generated[spec]) curated[spec] = files;
  return { schema: SCHEMA, inputs: computeInputs({ specs, routes, generated }), generated: canonicalRecord(generated), curated: canonicalRecord(curated) };
}

/** Lists, per spec, the route names it visits that the route table does not define. */
function unresolvedRoutes(specs, routes) {
  const names = new Set(routes.map((r) => r.name).filter(Boolean));
  const out = {};
  for (const s of specs) {
    const missing = s.routes.filter((r) => !names.has(r));
    if (missing.length) out[s.file] = missing;
  }
  return out;
}

/** Lists the spec files of a map that visit a route whose uri matches the path of `url`, a `{param}` segment matching any one segment; empty when none matches. */
function specsForUrl(map, url) {
  const parts = (p) => String(p).replace(/^\/+|\/+$/g, '').split('/');
  const got = parts(new URL(url).pathname);
  const matches = (uri) => {
    const want = parts(uri);
    return want.length === got.length && want.every((w, i) => /^\{[^}]+\}$/.test(w) || w === got[i]);
  };
  const names = new Set((map.inputs.routes || []).filter(([, uri]) => matches(uri)).map(([name]) => name));
  return (map.inputs.specs || []).filter(([, routes]) => routes.some((r) => names.has(r))).map(([file]) => file);
}

/** Serializes a map with sorted keys and lists so it only changes when its content changes. */
function serializeMap(map) {
  const ordered = { schema: map.schema, inputs: map.inputs, generated: canonicalRecord(map.generated), curated: canonicalRecord(map.curated) };
  return `${JSON.stringify(ordered, null, 2)}\n`;
}

/** Reads the impact map of a project, or null when it does not exist. */
function readMap(config) {
  const file = path.join(config.cwd, config.map);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
}

/** Reads the impact map as it was committed at a git reference, or null when it did not exist there. */
function readMapAt(config, ref) {
  const res = require('child_process').spawnSync('git', ['show', `${ref}:${config.map}`], { cwd: config.cwd, encoding: 'utf8' });
  if (res.status !== 0) return null;
  try { return JSON.parse(res.stdout); } catch (_) { return null; }
}

/** Unites several maps so a spec reaches every file any of them lists, keeping paths that were renamed or deleted. */
function mergeMaps(...maps) {
  const present = maps.filter(Boolean);
  if (!present.length) return null;
  const unite = (key) => {
    const out = {};
    for (const m of present) for (const [spec, files] of Object.entries(m[key] || {})) out[spec] = [...(out[spec] || []), ...files];
    return canonicalRecord(out);
  };
  return { schema: SCHEMA, inputs: present[0].inputs, generated: unite('generated'), curated: unite('curated') };
}

/** Computes the current map of a project from its code, carrying the curated entries of the stored map. */
async function currentMap(config) {
  const specs = discoverSpecs(config.cwd, config.specs);
  const routes = await loadRouteTable(config);
  return { specs, routes, map: buildMap({ specs, routes, cwd: config.cwd, sources: config.impact.sources, previous: readMap(config) }) };
}

/** Compares the stored map with the code and lists the specs whose generated entries changed. */
async function checkMap(config) {
  const stored = readMap(config);
  if (!stored) return { fresh: false, missing: true, changed: [] };
  const { map } = await currentMap(config);
  if (stored.inputs === map.inputs) return { fresh: true, missing: false, changed: [] };
  const specs = new Set([...Object.keys(stored.generated || {}), ...Object.keys(map.generated)]);
  const changed = [...specs].filter((s) => JSON.stringify((stored.generated || {})[s]) !== JSON.stringify(map.generated[s])).sort();
  return { fresh: false, missing: false, changed };
}

/** Regenerates and writes the impact map, returning it with the specs and route table it was built from. */
async function refreshMap(config) {
  const current = await currentMap(config);
  fs.writeFileSync(path.join(config.cwd, config.map), serializeMap(current.map));
  return current;
}

/** Runs `impact.curated`, the project's command that prints the curated part of the map for the code as it is now (a JSON object from each spec to the files whose change selects it), and returns that object. */
function readCurated(config) {
  const cmd = config.impact.curated;
  const res = require('child_process').spawnSync(cmd, { cwd: config.cwd, shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (res.status !== 0) throw new DependencyError(`curated map command failed (${cmd}): ${(res.stderr || res.stdout || '').trim().split('\n').pop()}`);
  let curated;
  try { curated = JSON.parse(res.stdout); } catch (_) { throw new DependencyError(`curated map command did not print JSON (${cmd})`); }
  if (!curated || typeof curated !== 'object' || Array.isArray(curated) || !Object.values(curated).every(Array.isArray)) throw new DependencyError(`curated map must be a JSON object of file lists (${cmd})`);
  return curated;
}

module.exports = { SCHEMA, readMapAt, readCurated, mergeMaps, buildMap, computeInputs, serializeMap, readMap, currentMap, checkMap, refreshMap, unresolvedRoutes, specsForUrl };
