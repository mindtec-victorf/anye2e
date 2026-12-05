'use strict';
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('util');
const YAML = require('yaml');
const { loadConfig } = require('../config');
const { loadRequirements } = require('../requirements');
const { specsForUrl } = require('../map');
const { discoverSpecs } = require('../specs');
const { loadRouteTable } = require('../routes');

/** `anye2e requirement add --id <ref>-<rule> --title T [--url U] [--link L] [--json]`: appends an active requirement to the requirements file, keeping its comments, exits 2 on a missing argument or an id already there, and prints the specs that visit the route of `--url` according to the route table (none when no route matches). */
async function run(argv) {
  const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: { id: { type: 'string' }, title: { type: 'string' }, url: { type: 'string' }, link: { type: 'string' }, json: { type: 'boolean' } } });
  if (positionals[0] !== 'add' || !values.id || !values.title) {
    process.stderr.write('usage: anye2e requirement add --id <ref>-<rule> --title "<text>" [--url <screen address>] [--link <url>] [--json]\n');
    return 2;
  }
  const config = await loadConfig(process.cwd());
  const file = path.join(config.cwd, config.requirements.file);
  if (loadRequirements(file).some((r) => r.id === values.id)) {
    process.stderr.write(`requirement ${values.id} already exists in ${config.requirements.file}\n`);
    return 2;
  }
  const doc = YAML.parseDocument(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : 'requirements: []\n');
  if (!doc.has('requirements') || !YAML.isSeq(doc.get('requirements'))) doc.set('requirements', doc.createNode([]));
  doc.get('requirements').add(doc.createNode({ id: values.id, title: values.title, ...(values.link || values.url ? { link: values.link || values.url } : {}) }));
  const text = doc.toString();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  loadRequirements(file);
  const specs = values.url ? specsForUrl(discoverSpecs(config.cwd, config.specs), await loadRouteTable(config), values.url) : [];
  if (values.json) process.stdout.write(`${JSON.stringify({ id: values.id, file: config.requirements.file, specs })}\n`);
  else {
    process.stdout.write(`added ${values.id} to ${config.requirements.file}\n`);
    process.stdout.write(specs.length ? `specs on that screen: tag the one that covers it with @${values.id}\n${specs.map((s) => `  ${s}`).join('\n')}\n` : 'no spec visits that screen yet: write one tagged @' + values.id + '\n');
  }
  return 0;
}

module.exports = { run };
