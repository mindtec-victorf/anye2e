'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { selectSpecs } = require('../packages/core/src/select');
const { DEFAULTS } = require('../packages/core/src/config');
const { project } = require('./support/project');

const BIN = path.join(__dirname, '../packages/core/bin/anye2e.js');
const SPECS = [
  { file: 'e2e/specs/a.spec.ts', routes: ['a.index'], tags: ['T1-R1'], dynamic: false },
  { file: 'e2e/specs/b.spec.ts', routes: ['b.index'], tags: [], dynamic: false },
  { file: 'e2e/specs/c.spec.ts', routes: [], tags: [], dynamic: true },
];
const MAP = {
  generated: { 'e2e/specs/a.spec.ts': ['app/A.php', 'e2e/specs/a.spec.ts'], 'e2e/specs/b.spec.ts': ['app/B.php', 'e2e/specs/b.spec.ts'], 'e2e/specs/c.spec.ts': ['e2e/specs/c.spec.ts'] },
  curated: { 'e2e/specs/b.spec.ts': ['app/Legacy.php'] },
};
const CONFIG = { ...DEFAULTS, impact: { ...DEFAULTS.impact, global: ['composer.lock', 'config/**'] } };

/** Runs selection on the fixtures with the given policy and changed files. */
function sel(files, { policy = 'affected', map = MAP, config = CONFIG, requirements = [], ok = true } = {}) {
  return selectSpecs({ policy, changes: ok ? { ok: true, files } : { ok: false, reason: 'base-unavailable' }, map, specs: SPECS, config, requirements });
}

test('policy all selects everything', () => {
  const s = sel([], { policy: 'all' });
  assert.equal(s.all, true);
  assert.equal(s.why, 'policy');
  assert.equal(s.specs.length, 3);
});

test('a changed file that impact.ignore matches selects no spec of its own, even when it is unmapped', () => {
  const config = { ...CONFIG, impact: { ...CONFIG.impact, ignore: ['**/*.test.php'] } };
  assert.deepEqual(sel(['app/Unit.test.php'], { config }).specs, ['e2e/specs/c.spec.ts']);
  assert.deepEqual(sel(['app/Unit.test.php', 'app/B.php'], { config }).specs, ['e2e/specs/b.spec.ts', 'e2e/specs/c.spec.ts']);
});

test('impact.always adds its specs to every affected run with a change left after impact.ignore', () => {
  const config = { ...CONFIG, impact: { ...CONFIG.impact, ignore: ['**/*.test.php'], always: ['e2e/specs/a.spec.ts'] } };
  const s = sel(['app/B.php'], { config });
  assert.deepEqual(s.specs, ['e2e/specs/a.spec.ts', 'e2e/specs/b.spec.ts', 'e2e/specs/c.spec.ts']);
  assert.deepEqual(s.reasons['e2e/specs/a.spec.ts'], ['always']);
  assert.deepEqual(sel(['app/Unit.test.php'], { config }).specs, ['e2e/specs/c.spec.ts']);
});

test('missing map selects everything with no-impact-map', () => {
  assert.equal(sel(['app/A.php'], { map: null }).why, 'no-impact-map');
});

test('base unavailable selects everything', () => {
  assert.equal(sel([], { ok: false }).why, 'base-unavailable');
});

test('global file selects everything', () => {
  const s = sel(['config/app.php']);
  assert.equal(s.all, true);
  assert.equal(s.why, 'global-file:config/app.php');
});

test('changed controller selects mapped spec and dynamic spec only', () => {
  const s = sel(['app/A.php']);
  assert.equal(s.all, false);
  assert.deepEqual(s.specs, ['e2e/specs/a.spec.ts', 'e2e/specs/c.spec.ts']);
  assert.deepEqual(s.reasons['e2e/specs/a.spec.ts'], ['touches:app/A.php']);
  assert.deepEqual(s.reasons['e2e/specs/c.spec.ts'], ['dynamic-visit']);
});

test('curated entries select their spec', () => {
  assert.deepEqual(sel(['app/Legacy.php']).specs, ['e2e/specs/b.spec.ts', 'e2e/specs/c.spec.ts']);
});

test('deleted file still selects its specs', () => {
  assert.ok(sel(['app/B.php']).specs.includes('e2e/specs/b.spec.ts'));
});

test('changed spec is selected', () => {
  assert.deepEqual(sel(['e2e/specs/b.spec.ts']).reasons['e2e/specs/b.spec.ts'], ['spec-changed', 'touches:e2e/specs/b.spec.ts']);
});

test('support file under the specs directory selects everything', () => {
  assert.equal(sel(['e2e/specs/support/login.ts']).why, 'spec-support:e2e/specs/support/login.ts');
});

test('support file the map lists for a spec selects only that spec', () => {
  const map = { ...MAP, curated: { ...MAP.curated, 'e2e/specs/a.spec.ts': ['e2e/specs/recordings/a.json'] } };
  const s = sel(['e2e/specs/recordings/a.json'], { map });
  assert.equal(s.all, false);
  assert.deepEqual(s.reasons['e2e/specs/a.spec.ts'], ['touches:e2e/specs/recordings/a.json']);
  assert.ok(!s.specs.includes('e2e/specs/b.spec.ts'));
});

test('unmapped source file with matching requirement selects tagged specs', () => {
  const s = sel(['app/Other.php'], { requirements: [{ id: 'T1-R1', files: ['app/Other*.php'], status: 'active' }] });
  assert.equal(s.all, false);
  assert.deepEqual(s.reasons['e2e/specs/a.spec.ts'], ['requirement:T1-R1']);
});

test('unmapped source file without requirement selects everything', () => {
  assert.equal(sel(['app/Other.php']).why, 'unmapped:app/Other.php');
});

test('unmapped none ignores the file', () => {
  const config = { ...CONFIG, impact: { ...CONFIG.impact, unmapped: 'none' } };
  assert.deepEqual(sel(['app/Other.php'], { config }).specs, ['e2e/specs/c.spec.ts']);
});

test('files outside sources are ignored', () => {
  assert.deepEqual(sel(['README.md', 'docs/guide.md']).specs, ['e2e/specs/c.spec.ts']);
});

test('cli impact selects the spec touched by a controller change', () => {
  const { dir, commit } = project();
  assert.equal(spawnSync(process.execPath, [BIN, 'map'], { cwd: dir }).status, 0);
  commit('map');
  const ctrl = path.join(dir, 'app/Http/Controllers/BenefitController.php');
  fs.writeFileSync(ctrl, fs.readFileSync(ctrl, 'utf8').replace('{\n}', '{\n    public function index() {}\n}'));
  const res = spawnSync(process.execPath, [BIN, 'impact', '--event', 'manual', '--base', 'base', '--json'], { cwd: dir, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  const out = JSON.parse(res.stdout);
  assert.deepEqual(out.selection.specs, ['e2e/specs/benefits.spec.ts']);
  assert.equal(out.policy, 'affected');
});

test('cli impact adds the curated part impact.curated prints, and runs everything when it fails', () => {
  const curated = (cmd) => `export default { baseURL: 'http://localhost:8000', adapter: { routes: 'node routes.js' }, impact: { global: ['composer.lock'], curated: ${JSON.stringify(cmd)} } };\n`;
  const { dir, commit } = project({ 'curated.js': `process.stdout.write(${JSON.stringify(JSON.stringify({ 'e2e/specs/reports.spec.ts': ['app/Support/New.php'] }))});\n` });
  assert.equal(spawnSync(process.execPath, [BIN, 'map'], { cwd: dir }).status, 0);
  commit('map');
  fs.writeFileSync(path.join(dir, 'app/Support/New.php'), "<?php\n\nnamespace App\\Support;\n\nclass NewOne\n{\n}\n");
  const impact = () => JSON.parse(spawnSync(process.execPath, [BIN, 'impact', '--base', 'base', '--json'], { cwd: dir, encoding: 'utf8' }).stdout);
  fs.writeFileSync(path.join(dir, 'anye2e.config.mjs'), curated('node curated.js'));
  assert.deepEqual(impact().selection.specs, ['e2e/specs/reports.spec.ts']);
  fs.writeFileSync(path.join(dir, 'anye2e.config.mjs'), curated('node -e "process.exit(1)"'));
  assert.equal(impact().selection.why, 'curated-map-unavailable');
});

test('cli impact without a map selects everything', () => {
  const { dir } = project();
  const out = JSON.parse(spawnSync(process.execPath, [BIN, 'impact', '--base', 'base', '--json'], { cwd: dir, encoding: 'utf8' }).stdout);
  assert.equal(out.selection.why, 'no-impact-map');
});

test('cli impact treats unknown route names as dynamic', () => {
  const { dir, commit } = project({ 'e2e/specs/ghost.spec.ts': "import { test } from 'anye2e';\n\ntest('x', async ({ visit }) => {\n  await visit('ghost.index');\n});\n" });
  spawnSync(process.execPath, [BIN, 'map'], { cwd: dir });
  commit('map');
  fs.writeFileSync(path.join(dir, 'app/Models/Benefit.php'), "<?php\n\nnamespace App\\Models;\n\nfinal class Benefit\n{\n}\n");
  const out = JSON.parse(spawnSync(process.execPath, [BIN, 'impact', '--base', 'base', '--json'], { cwd: dir, encoding: 'utf8' }).stdout);
  assert.deepEqual(out.selection.reasons['e2e/specs/ghost.spec.ts'], ['dynamic-visit']);
});

test('renamed file still selects the specs that reached its old path', () => {
  const { dir, git, commit } = project();
  spawnSync(process.execPath, [BIN, 'map'], { cwd: dir });
  commit('map');
  git('tag', 'mapped');
  git('mv', 'app/Models/Benefit.php', 'app/Models/Perk.php');
  fs.writeFileSync(path.join(dir, 'app/Models/Perk.php'), "<?php\n\nnamespace App\\Models;\n\nclass Perk\n{\n}\n");
  const ctrl = path.join(dir, 'app/Http/Controllers/BenefitController.php');
  fs.writeFileSync(ctrl, fs.readFileSync(ctrl, 'utf8').replace('Models\\Benefit', 'Models\\Perk'));
  const live = JSON.parse(spawnSync(process.execPath, [BIN, 'impact', '--base', 'mapped', '--json'], { cwd: dir, encoding: 'utf8' }).stdout);
  assert.equal(live.selection.all, false, live.selection.why);
  assert.deepEqual(live.selection.specs, ['e2e/specs/benefits.spec.ts']);
  spawnSync(process.execPath, [BIN, 'map'], { cwd: dir });
  commit('rename');
  const committed = JSON.parse(spawnSync(process.execPath, [BIN, 'impact', '--base', 'mapped', '--json'], { cwd: dir, encoding: 'utf8' }).stdout);
  assert.deepEqual(committed.selection.specs, ['e2e/specs/benefits.spec.ts']);
});

test('cli impact explains why everything was selected', () => {
  const { dir } = project();
  const none = spawnSync(process.execPath, [BIN, 'impact', '--base', 'base'], { cwd: dir, encoding: 'utf8' });
  assert.match(none.stdout, /no impact map yet; run "npx anye2e map" and commit it/);
  spawnSync(process.execPath, [BIN, 'map'], { cwd: dir });
  const noBase = spawnSync(process.execPath, [BIN, 'impact', '--base', 'origin/nope'], { cwd: dir, encoding: 'utf8' });
  assert.match(noBase.stdout, /base origin\/nope is not available locally; fetch it or pass --base <ref>/);
});
