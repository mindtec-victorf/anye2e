'use strict';
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('util');
const { loadConfig } = require('../config');
const { loadRequirements } = require('../requirements');
const { guideHtml, anyguideSteps, loadVoice } = require('../guide/render');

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

/** Exports the test guide of a run: one self-contained HTML, its PDF and one anyguide.steps/1 file per passed scenario. */
async function run(argv) {
  const { values, positionals } = parseArgs({
    args: argv, allowPositionals: true,
    options: { run: { type: 'string' }, voice: { type: 'string' }, title: { type: 'string' }, theme: { type: 'string' }, out: { type: 'string' }, json: { type: 'boolean' } },
  });
  if (positionals[0] !== 'guide') { process.stderr.write('usage: anye2e export guide [--run <id>] [--voice <file.json>] [--theme <dir>] [--title <text>] [--out <dir>] [--json]\n'); return 2; }
  const config = await loadConfig(process.cwd());
  const runs = path.join(config.cwd, config.outDir, 'runs');
  const latest = path.join(runs, 'latest');
  const id = values.run || (fs.existsSync(latest) ? fs.readFileSync(latest, 'utf8').trim() : null);
  const runDir = id && path.join(runs, id);
  if (!runDir || !fs.existsSync(path.join(runDir, 'results.json'))) { process.stderr.write('anye2e: no run found; run "npx anye2e run --mode medium" first\n'); return 1; }
  const results = JSON.parse(fs.readFileSync(path.join(runDir, 'results.json'), 'utf8'));
  if (!results.tests.some((t) => Array.isArray(t.steps))) { process.stderr.write('anye2e: this run recorded no steps; run with --mode medium or full\n'); return 1; }
  const requirements = loadRequirements(path.join(config.cwd, config.requirements.file));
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
