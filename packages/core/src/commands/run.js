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

const POST_RUN = [];

/** Registers a step that runs after Playwright finishes, receiving the run state and returning an exit code contribution. */
function afterRun(step) {
  POST_RUN.push(step);
}

/** Builds the identifier of a run from the time and the current commit. */
function runId(sha) {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${(sha || 'nosha').slice(0, 7)}`;
}

/** Runs the specs selected for the current event and writes results, performance and reports under .anye2e. */
async function run(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      event: { type: 'string' }, base: { type: 'string' }, all: { type: 'boolean' }, mode: { type: 'string' },
      shard: { type: 'string' }, env: { type: 'string' }, 'record-network': { type: 'boolean' },
    },
  });
  const config = await loadConfig(process.cwd(), { env: values.env });
  assertHostAllowed(config.baseURL, config.hosts);
  const mode = values.mode || config.modes.default;
  if (!['basic', 'medium', 'full'].includes(mode)) { process.stderr.write(`anye2e: --mode must be basic, medium or full\n`); return 2; }
  const requirements = loadRequirements(path.join(config.cwd, config.requirements.file));
  const plan = await planRun(config, { event: values.event, base: values.base, all: values.all, write: true, requirements });
  if (plan.mapStatus.refreshed) process.stdout.write(`${config.map} refreshed (${plan.mapStatus.changed.join(', ') || 'route table changed'}); commit it with your specs\n`);
  const s = plan.selection;
  if (!s.specs.length) { process.stdout.write(`no specs selected (${s.why})\n`); return 0; }
  process.stdout.write(s.all ? `running all ${s.specs.length} specs (${s.why})\n` : `running ${s.specs.length} affected spec(s)\n`);

  const sha = headSha(config.cwd);
  const outDir = path.join(config.cwd, config.outDir);
  const id = runId(sha);
  const runDir = path.join(outDir, 'runs', id);
  fs.mkdirSync(runDir, { recursive: true });
  const routesFile = path.join(runDir, 'routes.json');
  fs.writeFileSync(routesFile, JSON.stringify(config.adapter.routes ? await loadRouteTable(config) : []));
  const abs = (p) => (p ? path.resolve(config.cwd, p) : null);
  const context = {
    cwd: config.cwd, env: config.env, baseURL: config.baseURL, insecure: config.insecure === true, mode, data: config.data, runDir, routesFile,
    ledger: path.join(runDir, 'ledger.jsonl'), sessionsFile: path.join(runDir, 'sessions.json'),
    networkReplay: values['record-network'] ? null : abs(config.network.replay),
    networkRecord: values['record-network'] ? abs(config.network.replay) : null,
    run: { id, event: plan.event, policy: plan.policy, mode, sha },
    selection: s,
  };
  if (context.networkRecord) fs.mkdirSync(context.networkRecord, { recursive: true });
  const contextFile = path.join(runDir, 'context.json');
  fs.writeFileSync(contextFile, JSON.stringify(context, null, 2));
  fs.writeFileSync(path.join(outDir, 'runs', 'latest'), `${id}\n`);

  const { exitCode } = await runPlaywright({ config, files: s.specs, mode, shard: values.shard, runDir, contextFile });
  let code = exitCode === 0 ? 0 : 1;
  for (const step of POST_RUN) code = Math.max(code, (await step({ config, plan, runDir, context, passed: exitCode === 0 })) || 0);
  process.stdout.write(`results: ${path.relative(config.cwd, runDir)}/results.json\n`);
  return code;
}

module.exports = { run, afterRun };
