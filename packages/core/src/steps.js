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
