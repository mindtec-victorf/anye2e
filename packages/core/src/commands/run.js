'use strict';
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('util');
const { loadConfig } = require('../config');
const { assertHostAllowed } = require('../guard');
const { planRun } = require('../plan');
const { loadRouteTable } = require('../routes');
const { headSha } = require('../git');
const { runPlaywright } = require('../runner/playwright');
const { loadRequirements } = require('../requirements');
const { createEvents } = require('../events');
const { explain } = require('../select');
const { DependencyError } = require('../errors');
const { preflight } = require('../preflight');
const { runInLinux } = require('../linux');

const POST_RUN = [];

/** Registers a named step that runs after Playwright finishes and returns an exit code contribution. */
function afterRun(name, step) {
  POST_RUN.push({ name, step });
}

/** Builds the identifier of a run from the time and the current commit. */
function runId(sha) {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${(sha || 'nosha').slice(0, 7)}`;
}

/** Streams new lines of a growing file to standard output until stopped. */
function tail(file) {
  let offset = 0;
  const flush = () => {
    if (!fs.existsSync(file)) return;
    const size = fs.statSync(file).size;
    if (size <= offset) return;
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(size - offset);
    fs.readSync(fd, buf, 0, buf.length, offset);
    fs.closeSync(fd);
    offset = size;
    process.stdout.write(buf);
  };
  const timer = setInterval(flush, 100);
  return () => { clearInterval(timer); flush(); };
}

/** Fails fast when the application under test does not answer. */
async function assertReachable(baseURL) {
  try {
    await fetch(baseURL, { redirect: 'manual', signal: AbortSignal.timeout(5000) });
  } catch (e) {
    throw new DependencyError(`application is not reachable at ${baseURL} (${(e.cause && e.cause.code) || e.name}); start it before running the suite`);
  }
}

/** Reads a run's results.json: outcome counts, flaky tests, polluters (contexts left open), slow tests (over half their timeout, slowest first) and failures with their `spec:line`. */
function outcomes(runDir) {
  const file = path.join(runDir, 'results.json');
  const tests = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).tests : [];
  const count = (st) => tests.filter((t) => t.status === st).length;
  const name = (t) => `${t.spec} › ${t.title}`;
  return {
    passed: count('passed'), failed: count('failed'), skipped: count('skipped'),
    flaky: tests.filter((t) => t.flaky).map(name),
    polluters: tests.filter((t) => t.polluter).map((t) => `${name(t)} (${t.polluter})`),
    slow: tests.filter((t) => t.slow).sort((a, b) => b.durationMs - a.durationMs).map((t) => `${name(t)} (${Math.round(t.durationMs / 1000)} s)`),
    failures: tests.filter((t) => t.status === 'failed').map((t) => ({ name: name(t), at: `${t.spec}:${t.line}` })),
  };
}

const MAX_ISOLATED = 10;

/** Runs each failed test again alone (its `spec:line`, one worker, its own folder and run context under `isolation/`) and returns the names of those that pass: victims of an order dependency. Reruns at most MAX_ISOLATED and says how many it skipped. */
async function victims({ config, mode, runDir, contextFile, failures, say }) {
  if (failures.length > MAX_ISOLATED) say(`isolation: ${failures.length - MAX_ISOLATED} failed test(s) not rerun (limit ${MAX_ISOLATED})\n`);
  const found = [];
  for (const [i, f] of failures.slice(0, MAX_ISOLATED).entries()) {
    const dir = path.join(runDir, 'isolation', String(i));
    fs.mkdirSync(dir, { recursive: true });
    const own = path.join(dir, 'context.json');
    fs.writeFileSync(own, JSON.stringify({ ...JSON.parse(fs.readFileSync(contextFile, 'utf8')), runDir: dir, eventsFile: path.join(dir, 'events.ndjson'), ledger: path.join(dir, 'ledger.jsonl') }));
    const { exitCode } = await runPlaywright({ config, files: [], mode, extra: [f.at, '--workers=1'], runDir: dir, contextFile: own, quiet: true }).done;
    if (exitCode === 0) found.push(f.name);
  }
  return found;
}

/** `(argv: string[]) => { own: string[], playwright: string[] }`: splits the arguments of `run` at the first `--`; what comes before is for AnyE2E, what comes after goes unchanged to Playwright Test (`-- --project=web --pass-with-no-tests`). Without `--`, every argument is for AnyE2E. */
function splitArgs(argv) {
  const cut = argv.indexOf('--');
  return cut < 0 ? { own: argv, playwright: [] } : { own: argv.slice(0, cut), playwright: argv.slice(cut + 1) };
}

/** Runs the specs selected for the current event, logging every step to the run's event file. Arguments after `--` go to Playwright Test. `--repeat N` runs each test N times and lists the tests whose outcomes mix passed and failed as flaky; `--cpu N` (or `Nx`) slows the CPU of every Chromium page N times, to show the tests that pass only on a fast machine; `--isolation` runs each failed test again alone and lists as victims (order-dependent) those that pass. `budget.minutes` caps the Playwright run; `--linux` runs the same command in the gate's Linux container (linux.js). The result also lists polluters and slow tests. */
async function run(argv) {
  const split = splitArgs(argv);
  if (split.own.includes('--linux')) {
    const at = split.own.indexOf('--linux');
    return runInLinux(argv.filter((_, i) => i !== at), await loadConfig(process.cwd()));
  }
  const { values } = parseArgs({
    args: split.own,
    options: {
      event: { type: 'string' }, base: { type: 'string' }, all: { type: 'boolean' }, mode: { type: 'string' },
      shard: { type: 'string' }, env: { type: 'string' }, 'record-network': { type: 'boolean' },
      events: { type: 'boolean' }, json: { type: 'boolean' }, repeat: { type: 'string' }, cpu: { type: 'string' },
      isolation: { type: 'boolean' },
    },
  });
  const repeat = values.repeat === undefined ? 1 : Number(values.repeat);
  const cpu = values.cpu === undefined ? 1 : Number(String(values.cpu).replace(/x$/i, ''));
  if (!Number.isInteger(repeat) || repeat < 1) { process.stderr.write('anye2e: --repeat must be a whole number of 1 or more\n'); return 2; }
  if (!(cpu >= 1)) { process.stderr.write('anye2e: --cpu must be a slowdown of 1 or more, such as 4 or 4x\n'); return 2; }
  const say = (msg) => (values.json ? process.stderr : process.stdout).write(msg);
  const config = await loadConfig(process.cwd(), { env: values.env });
  assertHostAllowed(config.baseURL, config.hosts);
  const mode = values.mode || config.modes.default;
  if (!['basic', 'medium', 'full'].includes(mode)) { process.stderr.write('anye2e: --mode must be basic, medium or full\n'); return 2; }

  const sha = headSha(config.cwd);
  const outDir = path.join(config.cwd, config.outDir);
  const id = runId(sha);
  const runDir = path.join(outDir, 'runs', id);
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'runs', 'latest'), `${id}\n`);
  const startedAtMs = Date.now();
  const eventsFile = path.join(runDir, 'events.ndjson');
  const emit = createEvents(eventsFile, startedAtMs);
  const stopTail = values.events ? tail(eventsFile) : () => {};
  const rel = (p) => path.relative(config.cwd, p);
  const result = { schema: 'anye2e.run/1', ok: false, id, policy: null, selected: 0, passed: 0, failed: 0, skipped: 0, flaky: [], polluters: [], slow: [], victims: [], status: null, results: rel(path.join(runDir, 'results.json')), report: rel(path.join(runDir, 'index.html')), events: rel(eventsFile) };
  const finish = (code, extra = {}) => {
    emit('done', { ok: code === 0, code, ...extra });
    stopTail();
    if (values.json) process.stdout.write(`${JSON.stringify({ ...result, ok: code === 0, ...extra })}\n`);
    return code;
  };

  emit('run', { id, pid: process.pid, sha, mode, version: require('../../../../package.json').version });
  const pending = preflight(config.cwd, { config, outDir: config.outDir }).filter((c) => !c.ok && !c.dismissed);
  for (const c of pending) say(`preflight: ${c.id} pending — ${c.fix} (not now: npx anye2e preflight --dismiss ${c.id})\n`);
  if (pending.length) emit('preflight', { pending: pending.map((c) => c.id) });
  try {
    const requirements = loadRequirements(path.join(config.cwd, config.requirements.file));
    const plan = await planRun(config, { event: values.event, base: values.base, all: values.all, write: true, requirements });
    const s = plan.selection;
    result.policy = plan.policy;
    result.selected = s.specs.length;
    emit('plan', { event: plan.event, policy: plan.policy, selected: s.specs.length, all: s.all, why: s.why, mapRefreshed: plan.mapStatus.refreshed });
    if (plan.routesError) say(`route table unavailable (${plan.routesError}); running every spec\n`);
    if (plan.curatedError) say(`curated map unavailable (${plan.curatedError}); running every spec\n`);
    if (plan.mapStatus.refreshed) say(`${config.map} refreshed (${plan.mapStatus.changed.join(', ') || 'route table changed'}); commit it with your specs\n`);
    if (!s.specs.length) { say(`no specs selected: ${explain(s, plan.event)}\n`); return finish(0); }
    say(s.all ? `running all ${s.specs.length} specs: ${explain(s, plan.event)}\n` : `running ${s.specs.length} affected spec(s)\n`);
    if ((!config.network.replay && !config.playwrightConfig) || values['record-network']) await assertReachable(config.baseURL);

    const routesFile = path.join(runDir, 'routes.json');
    let routes = [];
    if (config.adapter.routes && !plan.routesError) {
      try { routes = await loadRouteTable(config); } catch (e) { if (!(e instanceof DependencyError)) throw e; say(`route table unavailable (${e.message}); visit() by route name will fail\n`); }
    }
    fs.writeFileSync(routesFile, JSON.stringify(routes));
    const abs = (p) => (p ? path.resolve(config.cwd, p) : null);
    const context = {
      cwd: config.cwd, env: config.env, baseURL: config.baseURL, insecure: config.insecure === true, mode, data: config.data, runDir, routesFile,
      ledger: path.join(runDir, 'ledger.jsonl'), sessionsFile: path.join(runDir, 'sessions.json'), eventsFile, startedAtMs,
      networkReplay: values['record-network'] ? null : abs(config.network.replay),
      networkRecord: values['record-network'] ? abs(config.network.replay) : null,
      run: { id, event: plan.event, policy: plan.policy, mode, sha }, cpu, blur: config.blur,
      selection: s,
    };
    if (context.networkRecord) fs.mkdirSync(context.networkRecord, { recursive: true });
    const contextFile = path.join(runDir, 'context.json');
    fs.writeFileSync(contextFile, JSON.stringify(context, null, 2));

    const budget = config.budget.minutes ? ['--global-timeout', String(config.budget.minutes * 60000)] : [];
    const pw = runPlaywright({ config, files: s.specs, mode, shard: values.shard, extra: [...(repeat > 1 ? ['--repeat-each', String(repeat)] : []), ...budget, ...split.playwright], runDir, contextFile, quiet: values.json || values.events });
    emit('playwright', { pid: pw.child.pid });
    let stopped = false;
    const onStop = () => { stopped = true; pw.child.kill('SIGTERM'); };
    process.once('SIGTERM', onStop);
    process.once('SIGINT', onStop);
    const { exitCode } = await pw.done;
    process.removeListener('SIGTERM', onStop);
    process.removeListener('SIGINT', onStop);
    const { failures, ...counts } = outcomes(runDir);
    Object.assign(result, counts);
    if (stopped) { say('run stopped\n'); return finish(130, { stopped: true }); }
    if (config.budget.minutes && Date.now() - startedAtMs > config.budget.minutes * 60000) say(`over budget: the run passed budget.minutes (${config.budget.minutes})\n`);
    if (values.isolation && failures.length) result.victims = await victims({ config, mode, runDir, contextFile, failures, say });

    let code = exitCode === 0 ? 0 : 1;
    for (const { name, step } of POST_RUN) {
      const contribution = (await step({ config, plan, runDir, context, passed: exitCode === 0, say, result })) || 0;
      emit('post', { step: name, code: contribution });
      code = Math.max(code, contribution);
    }
    const list = (label, items) => { if (items.length) say(`${label}: ${items.length}\n${items.map((t) => `  ${t}\n`).join('')}`); };
    list('flaky (passed and failed across attempts)', result.flaky);
    list('victims (fail in the suite, pass alone: order-dependent)', result.victims);
    list('polluters (left browser contexts open, closed by AnyE2E)', result.polluters);
    list('slow (over half the timeout)', result.slow);
    say(`results: ${result.results}\n`);
    return finish(code);
  } catch (e) {
    emit('error', { message: e.message });
    finish(e.exitCode || 1, { error: e.message });
    throw e;
  }
}

module.exports = { run, afterRun, splitArgs };
