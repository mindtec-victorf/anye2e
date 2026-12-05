'use strict';
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('util');

/** Writes a spec draft from an AnyFlow flow: it opens `start`, captures the first screen and follows the first arrow out of each screen until none is left or a screen repeats, one `test.step` per arrow (named by its label and, when present, its condition) that clicks the arrow's selector and then captures the next screen; an arrow without a selector throws inside its step until someone writes it. */
function specFromFlow(flow, start) {
  const q = (v) => JSON.stringify(String(v));
  const byId = new Map((flow.screens || []).map((s) => [s.id, s]));
  const first = (flow.screens || [])[0];
  const lines = ["import { test, expect } from 'anye2e';", '', `test(${q(flow.title || 'flow')}, async ({ page, step }) => {`, `  await page.goto(${q(start)});`];
  if (first) lines.push(`  await step.capture(${q(first.label || first.id)});`);
  const seen = new Set(first ? [first.id] : []);
  let current = first;
  while (current) {
    const edge = (flow.edges || []).find((e) => e.from === current.id);
    const next = edge && byId.get(edge.to);
    if (!next || seen.has(next.id)) break;
    const name = edge.logic ? `${edge.label || edge.id} (${edge.logic})` : edge.label || edge.id;
    const act = edge.from_selector ? `await page.locator(${q(edge.from_selector)}).click();` : `throw new Error(${q(`write this step: ${name}`)});`;
    lines.push(`  await test.step(${q(name)}, async () => {`, `    ${act}`, '  });', `  await step.capture(${q(next.label || next.id)});`);
    seen.add(next.id);
    current = next;
  }
  lines.push('});', '');
  return lines.join('\n');
}

/** `anye2e draft spec --flow <folder> --url <start path> [--out <file>]`: prints the spec draft of an AnyFlow flow, or writes it to `--out` without overwriting an existing file; exits 2 on a missing argument, a missing flow.json or an existing `--out`. */
async function run(argv) {
  const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: { flow: { type: 'string' }, url: { type: 'string' }, out: { type: 'string' } } });
  const file = values.flow && path.resolve(values.flow, 'flow.json');
  if (positionals[0] !== 'spec' || !values.url || !file || !fs.existsSync(file)) {
    process.stderr.write('usage: anye2e draft spec --flow <folder with flow.json> --url <start path> [--out <file>]\n');
    return 2;
  }
  const text = specFromFlow(JSON.parse(fs.readFileSync(file, 'utf8')), values.url);
  if (!values.out) {
    process.stdout.write(text);
    return 0;
  }
  if (fs.existsSync(values.out)) {
    process.stderr.write(`anye2e: ${values.out} already exists\n`);
    return 2;
  }
  fs.mkdirSync(path.dirname(path.resolve(values.out)), { recursive: true });
  fs.writeFileSync(values.out, text);
  process.stdout.write(`wrote ${values.out}\n`);
  return 0;
}

module.exports = { run, specFromFlow };
