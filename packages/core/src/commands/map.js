'use strict';
const { parseArgs } = require('util');
const { loadConfig } = require('../config');
const { checkMap, refreshMap } = require('../map');

/** Writes the impact map, or with --check reports whether the stored map is fresh. */
async function run(argv) {
  const { values } = parseArgs({ args: argv, options: { check: { type: 'boolean' }, env: { type: 'string' } } });
  const config = await loadConfig(process.cwd(), { env: values.env });
  if (values.check) {
    const res = await checkMap(config);
    if (res.fresh) { process.stdout.write(`${config.map} is fresh\n`); return 0; }
    const detail = res.missing ? 'missing' : `stale: ${res.changed.join(', ') || 'route table changed'}`;
    process.stdout.write(`${config.map} is ${detail}; run "npx anye2e map"\n`);
    return 1;
  }
  const { map } = await refreshMap(config);
  process.stdout.write(`${config.map} updated (${Object.keys(map.generated).length} specs)\n`);
  return 0;
}

module.exports = { run };
