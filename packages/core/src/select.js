'use strict';
const path = require('path');

/** Tells whether a path matches any of the given glob patterns. */
function matchesAny(file, globs = []) {
  return globs.some((g) => path.posix.matchesGlob(file, g));
}

/** Tells whether a path lies inside one of the given directories. */
function inside(file, dirs) {
  return dirs.some((d) => file === d || file.startsWith(`${d.replace(/\/$/, '')}/`));
}

/** Selects every spec with the same reason. */
function everything(specs, why) {
  return { all: true, specs: specs.map((s) => s.file), reasons: Object.fromEntries(specs.map((s) => [s.file, [why]])), why };
}

/** Selects the specs a set of changed files affects, explaining each choice and resolving doubt toward running more. A changed file inside the specs folder that is not a spec runs every spec, unless the impact map lists it for some specs (a spec's recording, say): then it runs those. A changed file that matches `impact.ignore` (unit tests, generated files) selects no spec of its own; dynamic specs still run, as they do for every affected run. When any changed file is left after `impact.ignore`, the specs matching `impact.always` run too. */
function selectSpecs({ policy, changes, map, specs, config, requirements = [] }) {
  if (policy === 'all') return everything(specs, 'policy');
  if (!changes.ok) return everything(specs, changes.reason);
  if (!map) return everything(specs, 'no-impact-map');
  const files = changes.files.filter((f) => !matchesAny(f, config.impact.ignore));
  const global = files.find((f) => matchesAny(f, config.impact.global));
  if (global) return everything(specs, `global-file:${global}`);
  const specFiles = new Set(specs.map((s) => s.file));
  const reached = new Set([...Object.values(map.generated || {}), ...Object.values(map.curated || {})].flat());
  const support = files.find((f) => inside(f, [config.specs]) && !specFiles.has(f) && !reached.has(f));
  if (support) return everything(specs, `spec-support:${support}`);

  const reasons = {};
  const add = (spec, why) => { (reasons[spec] = reasons[spec] || []).push(why); };
  const mapped = new Set();
  for (const s of specs) {
    const reach = new Set([...((map.generated || {})[s.file] || []), ...((map.curated || {})[s.file] || [])]);
    if (files.includes(s.file)) add(s.file, 'spec-changed');
    for (const f of files) if (reach.has(f)) { add(s.file, `touches:${f}`); mapped.add(f); }
    if (s.dynamic) add(s.file, 'dynamic-visit');
    if (files.length && matchesAny(s.file, config.impact.always)) add(s.file, 'always');
  }
  const unmapped = files.filter((f) => !mapped.has(f) && !specFiles.has(f) && inside(f, config.impact.sources));
  for (const f of unmapped) {
    if (config.impact.unmapped === 'none') continue;
    if (config.impact.unmapped === 'all') return everything(specs, `unmapped:${f}`);
    const reqs = requirements.filter((r) => r.status !== 'retired' && matchesAny(f, r.files));
    const tagged = specs.filter((s) => reqs.some((r) => s.tags.includes(r.id)));
    if (!tagged.length) return everything(specs, `unmapped:${f}`);
    for (const s of tagged) for (const r of reqs) if (s.tags.includes(r.id)) add(s.file, `requirement:${r.id}`);
  }
  const selected = Object.keys(reasons).sort();
  return { all: false, specs: selected, reasons, why: selected.length ? 'affected' : 'nothing-affected' };
}

/** Explains in one sentence why a selection ran every spec, or why it ran the specs it did. */
function explain(selection, event) {
  const [kind, detail] = selection.why.split(/:(.*)/s);
  const reasons = {
    policy: `the ${event.name}${event.target ? `:${event.target}` : ''} event runs every spec`,
    'no-impact-map': 'no impact map yet; run "npx anye2e map" and commit it',
    'base-unavailable': `base ${event.base} is not available locally; fetch it or pass --base <ref>`,
    'global-file': `${detail} changed and is listed in impact.global`,
    'spec-support': `${detail} is shared by the specs`,
    unmapped: `${detail} is outside the impact map and no requirement covers it`,
    affected: 'specs reaching the changed files',
    'nothing-affected': 'no spec reaches the changed files',
    'route-table-unavailable': 'the route table is unavailable',
    'curated-map-unavailable': 'the impact.curated command failed',
  };
  return reasons[kind] || selection.why;
}

module.exports = { selectSpecs, matchesAny, explain, everything };
