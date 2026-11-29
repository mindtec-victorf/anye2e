'use strict';
const path = require('path');
const { afterRun } = require('./commands/run');
const { evaluatePerf } = require('./perf');

afterRun(({ config, runDir }) => {
  const { regressions, overBudget } = evaluatePerf({ runDir, config, baselineDir: path.join(config.cwd, config.outDir, 'baseline') });
  for (const r of regressions) process.stdout.write(`perf regression: ${r.spec} ${r.metric} ${r.baseline} → ${r.current} (baseline kept; "npx anye2e perf accept" to accept)\n`);
  for (const b of overBudget) process.stdout.write(`perf budget: ${b.spec} ${b.metric} ${b.current} > ${b.limit}\n`);
  return config.perf.failOnBudget && overBudget.length ? 1 : 0;
});

afterRun(({ config, runDir, plan }) => {
  const fs = require('fs');
  const { loadRequirements, buildMatrix } = require('./requirements');
  const requirements = loadRequirements(path.join(config.cwd, config.requirements.file));
  if (!requirements.length) return 0;
  const unitJunits = config.requirements.unitReports.flatMap((g) => fs.globSync(g, { cwd: config.cwd }).map((f) => path.join(config.cwd, f)));
  const matrix = buildMatrix({ requirements, e2eJunit: path.join(runDir, 'junit.xml'), unitJunits, specs: plan.specs, selection: plan.selection });
  fs.writeFileSync(path.join(runDir, 'requirements.json'), JSON.stringify(matrix, null, 2));
  if (config.requirements.gate !== 'every-requirement-has-passing-e2e' || plan.policy !== 'all' || !matrix.gateFailures.length) return 0;
  process.stdout.write(`requirements without passing e2e: ${matrix.gateFailures.join(', ')}\n`);
  return 1;
});

afterRun(({ config, runDir }) => {
  const { writeReport } = require('./report');
  process.stdout.write(`report: ${path.relative(config.cwd, writeReport(runDir))}\n`);
  return 0;
});

afterRun(({ config, runDir, plan, context, passed }) => {
  const fs = require('fs');
  const os = require('os');
  const { isDirty } = require('./git');
  const { publishStatus, describeRun, runner } = require('./status');
  if (plan.policy !== 'all' || config.status.publish === 'off') return 0;
  if (isDirty(config.cwd)) { process.stdout.write('uncommitted changes: status not published\n'); return 0; }
  const tests = JSON.parse(fs.readFileSync(path.join(runDir, 'results.json'), 'utf8')).tests;
  const ok = passed && tests.every((t) => t.status !== 'failed');
  const state = ok ? 'success' : 'failure';
  const description = describeRun({ passed: tests.filter((t) => t.status === 'passed').length, total: tests.length, who: runner(config.cwd), host: os.hostname(), version: require('../../../package.json').version });
  const targetUrl = config.status.reportUrl ? config.status.reportUrl.replace('{run}', context.run.id).replace('{sha}', context.run.sha) : null;
  try {
    publishStatus({ sha: context.run.sha, state, description, targetUrl, context: config.status.context, cwd: config.cwd });
    process.stdout.write(`status ${config.status.context}: ${state} on ${context.run.sha.slice(0, 7)}\n`);
  } catch (e) {
    process.stdout.write(`status not published: ${e.message}\n`);
  }
  return 0;
});
