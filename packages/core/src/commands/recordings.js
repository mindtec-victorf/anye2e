'use strict';
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('util');
const { loadConfig } = require('../config');
const { planRun } = require('../plan');
const { loadRequirements } = require('../requirements');
const { spawnSync } = require('child_process');
const { playwrightCli } = require('../runner/playwright');
const { matchesAny, explain } = require('../select');

/** The recording of a spec: `<dir>/<spec path inside the specs folder, without .spec.<ext>>.json`, with `/`. */
function recordingOf(spec, specsDir, dir) {
  return path.posix.join(dir, `${path.posix.relative(specsDir, spec).replace(/\.spec\.[cm]?[jt]s$/, '')}.json`);
}

/** The recorded specs a change made old: each spec with a recording that the impact selection picks for a changed file it reaches (`touches:<file>`) outside `ignore`, unless the change also brings that recording. A selection of every spec (an unmapped or global file) names no spec: `unsure` carries its reason instead. Returns `{ stale: spec → the files, unsure: reason | null }`. */
function staleRecordings(plan, specsDir, dir, exists, ignore = []) {
  if (plan.selection.all) return { stale: {}, unsure: plan.selection.why };
  const changed = new Set(plan.changes.files || []);
  const stale = {};
  for (const spec of plan.selection.specs) {
    const files = plan.selection.reasons[spec].filter((r) => r.startsWith('touches:')).map((r) => r.slice(8)).filter((f) => !matchesAny(f, ignore));
    const recording = recordingOf(spec, specsDir, dir);
    if (files.length && exists(recording) && !changed.has(recording)) stale[spec] = files;
  }
  return { stale, unsure: null };
}

/** Records the specs again with Playwright Test (`ANYE2E_RECORD=1`, which `anye2e/replay` reads), then replays them once to check the new recordings; uses the project's `playwrightConfig` when set. Returns 0 when both passed, else 1. */
function recordAgain(config, specs) {
  const args = [playwrightCli(config.cwd), 'test', ...(config.playwrightConfig ? ['-c', config.playwrightConfig] : []), ...specs, '--reporter=line'];
  const pass = (record) => spawnSync(process.execPath, args, { cwd: config.cwd, stdio: 'inherit', env: { ...process.env, ANYE2E_RECORD: record } }).status === 0;
  return pass('1') && pass('') ? 0 : 1;
}

/** `anye2e recordings stale [--dir <dir>] [--base <ref>] [--event <e>] [--json]`: lists the recordings the change against the base made old, with the changed files that reached them, and exits 1 when there is one; when the change selects every spec it says why instead and exits 0; `--json` prints one `anye2e.recordings/1` line. `anye2e recordings record [<spec>...]`: records those specs again (without specs, the stale ones) and replays them once. `--dir` defaults to `recordings.dir` of the config. */
async function run(argv) {
  const [sub, ...rest] = argv;
  const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { dir: { type: 'string' }, base: { type: 'string' }, event: { type: 'string' }, json: { type: 'boolean' } } });
  const config = await loadConfig(process.cwd());
  const dir = values.dir || config.recordings.dir;
  if (!['stale', 'record'].includes(sub) || !dir || (sub === 'stale' && positionals.length)) {
    process.stderr.write('usage: anye2e recordings stale [--dir <recordings dir>] [--base <ref>] [--event <event>] [--json]\n       anye2e recordings record [<spec>...] [--dir <recordings dir>] [--base <ref>]\n');
    return 2;
  }
  if (sub === 'record' && positionals.length) return recordAgain(config, positionals);
  const requirements = loadRequirements(path.join(config.cwd, config.requirements.file));
  const plan = await planRun(config, { event: values.event, base: values.base, requirements });
  const { stale, unsure } = staleRecordings(plan, config.specs, dir, (f) => fs.existsSync(path.join(config.cwd, f)), config.recordings.ignore);
  const specs = Object.keys(stale);
  if (sub === 'record') {
    if (!specs.length) { process.stdout.write('no stale recording\n'); return 0; }
    return recordAgain(config, specs);
  }
  if (values.json) process.stdout.write(`${JSON.stringify({ schema: 'anye2e.recordings/1', base: plan.event.base, stale, unsure })}\n`);
  else {
    if (unsure) process.stdout.write(`unsure: ${explain(plan.selection, plan.event)}; check whether a recording depends on it
`);
    for (const spec of specs) process.stdout.write(`stale: ${recordingOf(spec, config.specs, dir)}  ← ${stale[spec].join(', ')}\n`);
    process.stdout.write(specs.length ? `${specs.length} recording(s) to record again\n` : 'no stale recording\n');
  }
  return specs.length ? 1 : 0;
}

module.exports = { run, staleRecordings, recordingOf };
