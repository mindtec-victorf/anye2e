'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { project } = require('./support/project');
const { loadConfig } = require('../packages/core/src/config');
const { loadRouteTable } = require('../packages/core/src/routes');
const { discoverSpecs } = require('../packages/core/src/specs');
const { buildMap, computeInputs, serializeMap, checkMap, refreshMap, unresolvedRoutes, specsForUrl } = require('../packages/core/src/map');
const { DependencyError } = require('../packages/core/src/errors');

const BIN = path.join(__dirname, '../packages/core/bin/anye2e.js');

/** Builds the impact map of a project from its config. */
async function mapOf(dir, previous) {
  const cfg = await loadConfig(dir);
  const routes = await loadRouteTable(cfg, dir);
  return buildMap({ specs: discoverSpecs(dir, cfg.specs), routes, cwd: dir, sources: cfg.impact.sources, previous });
}

test('builds generated entries from route files', async () => {
  const { dir } = project();
  const map = await mapOf(dir);
  assert.equal(map.schema, 'anye2e.map/1');
  assert.match(map.inputs, /^sha256:[0-9a-f]{64}$/);
  assert.deepEqual(map.generated['e2e/specs/benefits.spec.ts'], ['app/Http/Controllers/BenefitController.php', 'app/Models/Benefit.php', 'e2e/specs/benefits.spec.ts']);
  assert.deepEqual(map.generated['e2e/specs/reports.spec.ts'], ['app/Http/Controllers/ReportController.php', 'e2e/specs/reports.spec.ts']);
});

test('keeps curated entries for existing specs and drops removed specs', async () => {
  const { dir } = project();
  const previous = { curated: { 'e2e/specs/benefits.spec.ts': ['app/Support/Orphan.php'], 'e2e/specs/gone.spec.ts': ['x'] } };
  const map = await mapOf(dir, previous);
  assert.deepEqual(map.curated, { 'e2e/specs/benefits.spec.ts': ['app/Support/Orphan.php'] });
});

test('serialization is stable', () => {
  const a = { schema: 'anye2e.map/1', inputs: 'sha256:x', generated: { b: ['z', 'y', 'y'], a: ['x'] }, curated: {} };
  const b = { curated: {}, generated: { a: ['x'], b: ['y', 'z'] }, inputs: 'sha256:x', schema: 'anye2e.map/1' };
  assert.equal(serializeMap(a), serializeMap(b));
  assert.ok(serializeMap(a).endsWith('}\n'));
});

test('inputs ignore CRLF and unrelated content edits', async () => {
  const { dir } = project();
  const before = (await mapOf(dir)).inputs;
  const file = path.join(dir, 'app/Models/Benefit.php');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/\n/g, '\r\n').replace('class Benefit', 'final class Benefit'));
  assert.equal((await mapOf(dir)).inputs, before);
});

test('inputs change when an import changes', async () => {
  const { dir } = project();
  const before = (await mapOf(dir)).inputs;
  fs.writeFileSync(path.join(dir, 'app/Http/Controllers/ReportController.php'), "<?php\n\nnamespace App\\Http\\Controllers;\n\nuse App\\Support\\Orphan;\n\nclass ReportController\n{\n}\n");
  assert.notEqual((await mapOf(dir)).inputs, before);
});

test('check reports stale map after an import changes', async () => {
  const { dir } = project();
  const cfg = await loadConfig(dir);
  await refreshMap(cfg);
  assert.deepEqual(await checkMap(cfg), { fresh: true, missing: false, changed: [] });
  fs.writeFileSync(path.join(dir, 'app/Http/Controllers/ReportController.php'), "<?php\n\nnamespace App\\Http\\Controllers;\n\nuse App\\Support\\Orphan;\n\nclass ReportController\n{\n}\n");
  assert.deepEqual(await checkMap(cfg), { fresh: false, missing: false, changed: ['e2e/specs/reports.spec.ts'] });
});

test('check reports missing map', async () => {
  const { dir } = project();
  assert.deepEqual(await checkMap(await loadConfig(dir)), { fresh: false, missing: true, changed: [] });
});

test('unknown route names are reported per spec', async () => {
  const { dir } = project({ 'e2e/specs/ghost.spec.ts': "import { test } from 'anye2e';\n\ntest('x', async ({ visit }) => {\n  await visit('ghost.index');\n});\n" });
  const cfg = await loadConfig(dir);
  assert.deepEqual(unresolvedRoutes(discoverSpecs(dir, cfg.specs), await loadRouteTable(cfg, dir)), { 'e2e/specs/ghost.spec.ts': ['ghost.index'] });
});

test('missing adapter command throws DependencyError', async () => {
  const { dir } = project({ 'anye2e.config.mjs': "export default { baseURL: 'http://localhost:8000' };\n" });
  await assert.rejects(loadRouteTable(await loadConfig(dir), dir), DependencyError);
});

test('computeInputs is order independent', () => {
  const routes = [{ name: 'a', uri: '/a', methods: ['GET'], file: 'x' }];
  const one = computeInputs({ specs: [{ file: 's', routes: ['a'] }], routes, generated: { s: ['x', 's'] } });
  const two = computeInputs({ specs: [{ file: 's', routes: ['a'] }], routes, generated: { s: ['s', 'x'] } });
  assert.equal(one, two);
});

test('cli map writes the file and check passes', () => {
  const { dir } = project();
  const write = spawnSync(process.execPath, [BIN, 'map'], { cwd: dir, encoding: 'utf8' });
  assert.equal(write.status, 0, write.stderr);
  assert.match(write.stdout, /anye2e\.map\.json updated \(2 specs\)/);
  const check = spawnSync(process.execPath, [BIN, 'map', '--check'], { cwd: dir, encoding: 'utf8' });
  assert.equal(check.status, 0);
  assert.match(check.stdout, /anye2e\.map\.json is fresh/);
});

test('cli map --check exits 1 on a missing map', () => {
  const { dir } = project();
  const check = spawnSync(process.execPath, [BIN, 'map', '--check'], { cwd: dir, encoding: 'utf8' });
  assert.equal(check.status, 1);
  assert.match(check.stdout + check.stderr, /missing/);
});

test('route files that are absolute or missing do not break the map', () => {
  const { dir } = project();
  const specs = [{ file: 'e2e/specs/benefits.spec.ts', routes: ['benefits.index', 'benefits.edit'] }];
  const routes = [{ name: 'benefits.index', uri: '/b', methods: ['GET'], file: '/elsewhere/BenefitController.php' }, { name: 'benefits.edit', uri: '/e', methods: ['GET'], file: 'app/Gone.php' }];
  const map = buildMap({ specs, routes, cwd: dir, sources: ['app'] });
  assert.deepEqual(map.generated['e2e/specs/benefits.spec.ts'], ['e2e/specs/benefits.spec.ts']);
});

test('route table reads the native laravel route:list format', async () => {
  const native = [
    { domain: null, method: 'GET|HEAD', uri: 'benefits/{id}/edit', name: 'benefits.edit', action: 'App\\Http\\Controllers\\BenefitController@edit', middleware: ['web'] },
    { domain: null, method: 'GET|HEAD', uri: 'reports', name: 'reports.index', action: 'App\\Http\\Controllers\\ReportController', middleware: ['web'] },
    { domain: null, method: 'GET|HEAD', uri: '/', name: null, action: 'Closure', middleware: ['web'] },
  ];
  const { dir } = project({ 'native.js': `process.stdout.write(${JSON.stringify(JSON.stringify(native))});\n` });
  const routes = await loadRouteTable({ adapter: { routes: 'node native.js' }, cwd: dir });
  assert.deepEqual(routes, [
    { name: 'benefits.edit', uri: '/benefits/{id}/edit', methods: ['GET'], file: 'app/Http/Controllers/BenefitController.php' },
    { name: 'reports.index', uri: '/reports', methods: ['GET'], file: 'app/Http/Controllers/ReportController.php' },
    { name: null, uri: '/', methods: ['GET'], file: null },
  ]);
});

test('specsForUrl finds the specs that visit the route of an address, parameters included', () => {
  const routes = [{ name: 'benefits.index', uri: 'benefits' }, { name: 'benefits.show', uri: '/benefits/{benefit}' }];
  const specs = [{ file: 'e2e/specs/list.spec.js', routes: ['benefits.index'] }, { file: 'e2e/specs/show.spec.js', routes: ['benefits.show'] }];
  assert.deepEqual(specsForUrl(specs, routes, 'http://127.0.0.1:8000/benefits/12'), ['e2e/specs/show.spec.js']);
  assert.deepEqual(specsForUrl(specs, routes, 'http://127.0.0.1:8000/benefits/'), ['e2e/specs/list.spec.js']);
  assert.deepEqual(specsForUrl(specs, routes, 'http://127.0.0.1:8000/#/b/checkout'), []);
});
