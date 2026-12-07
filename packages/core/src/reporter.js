'use strict';
const fs = require('fs');
const path = require('path');
const { runtimeContext } = require('./context');
const { createEvents } = require('./events');

const TAG = /@([A-Za-z0-9][A-Za-z0-9._-]*)/g;

/** Returns the describe and test titles of a test, without the project and file entries Playwright prepends. */
function titlesOf(test) {
  const all = test.titlePath();
  const file = path.basename(test.location.file);
  const at = all.findIndex((t) => t === file || t.endsWith(`/${file}`) || t.endsWith(`\\${file}`));
  return all.slice(at + 1);
}

/** Turns a repository path into a file-name-safe slug. */
function slug(file) {
  return file.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
}

/** Playwright reporter that writes results.json and per-spec performance files for an AnyE2E run. */
class AnyE2EReporter {
  constructor() {
    this.ctx = runtimeContext();
    this.tests = [];
    this.perf = {};
    this.startedAt = new Date().toISOString();
    this.emit = this.ctx.eventsFile ? createEvents(this.ctx.eventsFile, this.ctx.startedAtMs) : () => {};
  }

  /** Records how many tests the run will execute. */
  onBegin(config, suite) {
    this.emit('suite', { total: suite.allTests().length });
  }

  /** Records that a test started. */
  onTestBegin(test) {
    this.emit('test_begin', this.identify(test));
  }

  /** Returns the spec path and title of a test. */
  identify(test) {
    const spec = path.relative(this.ctx.cwd, test.location.file).split(path.sep).join('/');
    const titles = titlesOf(test);
    return { spec, title: titles.join(' › ') };
  }

  /** Records the outcome, captures and performance data of a finished test, with `slow` when it took over half its timeout and `polluter`, the number of browser contexts it left open (the `anye2e-polluter` annotation). A test that runs again under the same spec and title (a retry, or a repetition from `--repeat`) keeps one entry: `attempts` lists every outcome in order, `flaky` is true when they mix passed and failed, and the status is the last outcome for a retry and failed for a repetition when any earlier repetition failed. */
  onTestEnd(test, result) {
    const { runDir, cwd } = this.ctx;
    const spec = path.relative(cwd, test.location.file).split(path.sep).join('/');
    const rel = (p) => path.relative(runDir, p).split(path.sep).join('/');
    const titles = titlesOf(test);
    const tags = new Set();
    for (const t of titles) for (const m of t.matchAll(TAG)) tags.add(m[1]);
    const find = (name) => result.attachments.find((a) => a.name === name && a.path);
    const perfAtt = result.attachments.find((a) => a.name === 'anye2e-perf');
    const stepsAtt = result.attachments.find((a) => a.name === 'anye2e-steps');
    if (perfAtt) {
      const data = JSON.parse((perfAtt.body || fs.readFileSync(perfAtt.path)).toString('utf8'));
      (this.perf[spec] = this.perf[spec] || []).push({ title: titles.join(' › '), ...data });
    }
    const existing = this.tests.findIndex((t) => t.spec === spec && t.title === titles.join(' › '));
    const entry = {
      spec,
      line: test.location.line,
      title: titles.join(' › '),
      tags: [...tags].sort(),
      profile: (test.annotations.find((a) => a.type === 'profile') || {}).description || null,
      status: result.status === 'timedOut' || result.status === 'interrupted' ? 'failed' : result.status,
      durationMs: result.duration,
      slow: Boolean(test.timeout) && result.duration > test.timeout / 2,
      polluter: Number((test.annotations.find((a) => a.type === 'anye2e-polluter') || {}).description || 0),
      steps: stepsAtt ? JSON.parse((stepsAtt.body || fs.readFileSync(stepsAtt.path)).toString('utf8')) : null,
      captures: result.attachments.filter((a) => a.name.startsWith('capture:') && a.path).map((a) => ({ label: a.name.slice(8), path: rel(a.path) })),
      video: find('video') ? rel(find('video').path) : null,
      har: find('anye2e-har') ? rel(find('anye2e-har').path) : null,
      trace: find('trace') ? rel(find('trace').path) : null,
      error: result.error ? String(result.error.message || result.error.value || '').replace(/\u001b\[[0-9;]*m/g, '') : null,
    };
    if (existing >= 0) {
      const prev = this.tests[existing];
      entry.attempts = [...(prev.attempts || [prev.status]), entry.status];
      if (result.retry === 0 && prev.status === 'failed') entry.status = 'failed';
      entry.flaky = entry.attempts.includes('passed') && entry.attempts.includes('failed');
      this.tests[existing] = entry;
    } else this.tests.push(entry);
    this.emit('test_end', { spec: entry.spec, title: entry.title, status: entry.status, durationMs: entry.durationMs, error: entry.error ? entry.error.split('\n')[0] : null });
  }

  /** Writes results.json and the per-spec performance files when the run ends. */
  onEnd() {
    const { runDir } = this.ctx;
    fs.mkdirSync(path.join(runDir, 'perf'), { recursive: true });
    for (const [spec, tests] of Object.entries(this.perf)) {
      fs.writeFileSync(path.join(runDir, 'perf', `${slug(spec)}.json`), JSON.stringify({ schema: 'anye2e.perf/1', spec, tests }, null, 2));
    }
    const results = {
      schema: 'anye2e.results/1',
      run: { ...this.ctx.run, startedAt: this.startedAt, finishedAt: new Date().toISOString() },
      selection: this.ctx.selection,
      tests: this.tests.sort((a, b) => a.spec.localeCompare(b.spec) || a.title.localeCompare(b.title)),
    };
    fs.writeFileSync(path.join(runDir, 'results.json'), JSON.stringify(results, null, 2));
  }

  /** Tells Playwright this reporter prints nothing to the terminal. */
  printsToStdio() {
    return false;
  }
}

module.exports = AnyE2EReporter;
module.exports.slug = slug;
