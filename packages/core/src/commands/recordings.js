'use strict';
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('util');
const { loadConfig } = require('../config');
const { planRun } = require('../plan');
const { loadRequirements } = require('../requirements');

/** The recording of a spec: `<dir>/<spec path inside the specs folder, without .spec.<ext>>.json`, with `/`. */
function recordingOf(spec, specsDir, dir) {
  return path.posix.join(dir, `${path.posix.relative(specsDir, spec).replace(/\.spec\.[cm]?[jt]s$/, '')}.json`);
}

/** The recorded specs a change made old: each spec with a recording that the impact selection picks, unless the change also brings that recording. Returns spec → the selection's reasons. */
function staleRecordings(plan, specsDir, dir, exists) {
  const changed = new Set(plan.changes.files || []);
  const stale = {};
  for (const spec of plan.selection.specs) {
    const recording = recordingOf(spec, specsDir, dir);
    if (exists(recording) && !changed.has(recording)) stale[spec] = plan.selection.reasons[spec];
  }
  return stale;
}

/** `anye2e recordings stale [--dir <dir>] [--base <ref>] [--event <e>] [--json]`: lists the recordings the change against the base made old, with why, and exits 1 when there is one; `--dir` defaults to `recordings.dir` of the config. `--json` prints one `anye2e.recordings/1` line. */
async function run(argv) {
  const [sub, ...rest] = argv;
  const { values } = parseArgs({ args: rest, options: { dir: { type: 'string' }, base: { type: 'string' }, event: { type: 'string' }, json: { type: 'boolean' } } });
  const config = await loadConfig(process.cwd());
  const dir = values.dir || config.recordings.dir;
  if (sub !== 'stale' || !dir) {
    process.stderr.write('usage: anye2e recordings stale [--dir <recordings dir>] [--base <ref>] [--event <event>] [--json]\n');
    return 2;
  }
  const requirements = loadRequirements(path.join(config.cwd, config.requirements.file));
  const plan = await planRun(config, { event: values.event, base: values.base, requirements });
  const stale = staleRecordings(plan, config.specs, dir, (f) => fs.existsSync(path.join(config.cwd, f)));
  const specs = Object.keys(stale);
  if (values.json) process.stdout.write(`${JSON.stringify({ schema: 'anye2e.recordings/1', base: plan.event.base, stale })}\n`);
  else {
    for (const spec of specs) process.stdout.write(`stale: ${recordingOf(spec, config.specs, dir)}  ← ${stale[spec].join(', ')}\n`);
    process.stdout.write(specs.length ? `${specs.length} recording(s) to record again\n` : 'no stale recording\n');
  }
  return specs.length ? 1 : 0;
}

module.exports = { run, staleRecordings, recordingOf };
