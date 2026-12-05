'use strict';
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('util');
const { loadConfig } = require('../config');
const { loadRequirements } = require('../requirements');
const { guideHtml, anyguideSteps, flowOf, scenarios, loadVoice } = require('../guide/render');

/** Prints a PDF of an HTML file with the Playwright Chromium. */
async function printPdf(htmlFile, pdfFile) {
  const { chromium } = require('@playwright/test');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(require('url').pathToFileURL(htmlFile).href, { waitUntil: 'load' });
    await page.pdf({ path: pdfFile, format: 'A4', printBackground: true, preferCSSPageSize: true });
  } finally {
    await browser.close();
  }
}

/** Quotes a value for a POSIX shell. */
const sh = (v) => `'${String(v).split("'").join("'\\''")}'`;

/** Writes, per passed scenario with captures, a folder `<out>/<scenario>/` with one HTML page per capture and `build.sh`, the AnyFlow commands (`$AF`) that build the flow `flows/<scenario>` from them; prints the folders, or one `anye2e.flow/1` line with `--json`. */
function exportFlows({ config, id, runDir, results, requirements, values }) {
  const out = path.resolve(values.out || path.join(runDir, 'flow'));
  const voice = loadVoice(values.voice && path.resolve(values.voice));
  const flows = scenarios(results, requirements).map((sc) => flowOf(sc, voice)).filter((f) => f.screens.length);
  for (const f of flows) {
    const dir = path.join(out, f.id);
    fs.mkdirSync(dir, { recursive: true });
    const target = `flows/${f.id}`;
    const lines = ['#!/bin/sh', 'set -e', ': "${AF:?set AF to the AnyFlow CLI}"', `$AF init --flow ${sh(target)} --title ${sh(f.title)}`];
    for (const s of f.screens) {
      const data = fs.readFileSync(path.join(runDir, s.path)).toString('base64');
      const file = path.join(dir, `${s.id}.html`);
      fs.writeFileSync(file, `<!doctype html><html><body style="margin:0"><img src="data:image/png;base64,${data}" alt="" style="display:block;width:100%"></body></html>\n`);
      lines.push(`$AF add-screen --flow ${sh(target)} --id ${s.id} --label ${sh(s.label)} --file ${sh(file.split(path.sep).join('/'))}`);
    }
    for (const e of f.edges) lines.push(`$AF add-edge --flow ${sh(target)} --from ${e.from} --to ${e.to} --label ${sh(e.label)}${e.selector ? ` --selector ${sh(e.selector)}` : ''}`);
    fs.writeFileSync(path.join(dir, 'build.sh'), `${lines.join('\n')}\n`);
  }
  const rel = (f) => path.relative(config.cwd, f).split(path.sep).join('/');
  if (values.json) process.stdout.write(`${JSON.stringify({ schema: 'anye2e.flow/1', ok: true, run: id, flows: flows.map((f) => ({ id: f.id, title: f.title, dir: rel(path.join(out, f.id)), screens: f.screens.length, edges: f.edges.length })) })}\n`);
  else process.stdout.write(flows.length ? `${flows.map((f) => `${rel(path.join(out, f.id, 'build.sh'))}  (${f.screens.length} screens)`).join('\n')}\nrun each build.sh with AF set to the AnyFlow CLI\n` : 'no passed test took captures; add step.capture() and run with --mode medium\n');
  return 0;
}

/** Exports the test guide of a run: one self-contained HTML, its PDF and one anyguide.steps/1 file per passed scenario. */
async function run(argv) {
  const { values, positionals } = parseArgs({
    args: argv, allowPositionals: true,
    options: { run: { type: 'string' }, voice: { type: 'string' }, title: { type: 'string' }, theme: { type: 'string' }, out: { type: 'string' }, json: { type: 'boolean' } },
  });
  if (!['guide', 'flow'].includes(positionals[0])) { process.stderr.write('usage: anye2e export guide|flow [--run <id>] [--voice <file.json>] [--theme <dir>] [--title <text>] [--out <dir>] [--json]\n'); return 2; }
  const config = await loadConfig(process.cwd());
  const runs = path.join(config.cwd, config.outDir, 'runs');
  const latest = path.join(runs, 'latest');
  const id = values.run || (fs.existsSync(latest) ? fs.readFileSync(latest, 'utf8').trim() : null);
  const runDir = id && path.join(runs, id);
  if (!runDir || !fs.existsSync(path.join(runDir, 'results.json'))) { process.stderr.write('anye2e: no run found; run "npx anye2e run --mode medium" first\n'); return 1; }
  const results = JSON.parse(fs.readFileSync(path.join(runDir, 'results.json'), 'utf8'));
  if (!results.tests.some((t) => Array.isArray(t.steps))) { process.stderr.write('anye2e: this run recorded no steps; run with --mode medium or full\n'); return 1; }
  const requirements = loadRequirements(path.join(config.cwd, config.requirements.file));
  if (positionals[0] === 'flow') return exportFlows({ config, id, runDir, results, requirements, values });
  const out = path.resolve(values.out || path.join(runDir, 'guide'));
  fs.mkdirSync(path.join(out, 'steps'), { recursive: true });
  const { html, scenarios } = guideHtml({ results, requirements, runDir, voice: loadVoice(values.voice && path.resolve(values.voice)), title: values.title, theme: values.theme && path.resolve(values.theme) });
  const htmlFile = path.join(out, 'guide.html');
  fs.writeFileSync(htmlFile, html);
  const pdfFile = path.join(out, 'guide.pdf');
  await printPdf(htmlFile, pdfFile);
  const steps = scenarios.map((sc) => {
    const f = path.join(out, 'steps', `${sc.id}.json`);
    fs.writeFileSync(f, JSON.stringify(anyguideSteps(sc), null, 2));
    return f;
  });
  const rel = (f) => path.relative(config.cwd, f).split(path.sep).join('/');
  const skipped = results.tests.filter((t) => t.status !== 'passed').map((t) => ({ title: t.title, status: t.status }));
  if (values.json) {
    process.stdout.write(JSON.stringify({ schema: 'anye2e.guide/1', ok: true, run: id, html: rel(htmlFile), pdf: rel(pdfFile), steps: steps.map(rel), scenarios: scenarios.map((s) => s.title), skipped }) + '\n');
  } else {
    process.stdout.write(`guide: ${rel(htmlFile)}\npdf: ${rel(pdfFile)}\n${scenarios.length} scenario(s)${skipped.length ? `; left out (not passed): ${skipped.map((s) => s.title).join(', ')}` : ''}\n`);
  }
  return 0;
}

module.exports = { run };
