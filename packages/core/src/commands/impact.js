'use strict';
const { parseArgs } = require('util');
const { loadConfig } = require('../config');
const path = require('path');
const { planRun } = require('../plan');
const { loadRequirements } = require('../requirements');
const { explain } = require('../select');

/** Prints which specs a run would execute for the current changes and why, without running them. */
async function run(argv) {
  const { values } = parseArgs({ args: argv, options: { event: { type: 'string' }, base: { type: 'string' }, all: { type: 'boolean' }, env: { type: 'string' }, json: { type: 'boolean' } } });
  const config = await loadConfig(process.cwd(), { env: values.env });
  const requirements = loadRequirements(path.join(config.cwd, config.requirements.file));
  const plan = await planRun(config, { event: values.event, base: values.base, all: values.all, requirements });
  if (values.json) {
    process.stdout.write(`${JSON.stringify({ event: plan.event, policy: plan.policy, map: plan.mapStatus, selection: plan.selection }, null, 2)}\n`);
    return 0;
  }
  const s = plan.selection;
  process.stdout.write(`event ${plan.event.name}${plan.event.target ? `:${plan.event.target}` : ''} · policy ${plan.policy} · base ${plan.event.base}\n`);
  if (!plan.mapStatus.fresh && !plan.mapStatus.missing && plan.policy !== 'all') process.stdout.write(`impact map is stale; "anye2e run" refreshes it, "anye2e map" writes it now\n`);
  process.stdout.write(s.all ? `all ${s.specs.length} specs: ${explain(s, plan.event)}\n` : `${s.specs.length} spec(s) selected: ${explain(s, plan.event)}\n`);
  if (!s.all) for (const spec of s.specs) process.stdout.write(`  ${spec}  ← ${s.reasons[spec].join(', ')}\n`);
  return 0;
}

module.exports = { run };
