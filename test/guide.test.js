'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { chromium } = require('@playwright/test');
const { startApp, runFixtureSpecs, resultsByTitle } = require('./support/pw');
const { e2eProject } = require('./support/e2eproject');
const { inPageBlur } = require('../packages/core/src/guide/blur');

let app;
test.before(async () => { app = await startApp(); });
test.after(() => app.stop());

const stepsOf = (r) => {
  const att = r.attachments.find((a) => a.name === 'anye2e-steps');
  return att ? JSON.parse(Buffer.from(att.body, 'base64').toString('utf8')) : null;
};

test('a medium run records each step by accessible name, in order with the captures', () => {
  const r = runFixtureSpecs({ baseURL: app.baseURL, mode: 'medium', specs: 'test/fixtures/pw/guide.spec.js' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const steps = stepsOf(resultsByTitle(r.report)['creates a benefit through the form']);
  assert.deepEqual(steps.map((s) => [s.action, s.name || s.label]), [
    ['goto', 'New benefit'], ['fill', 'Name'], ['select', 'Category'], ['fill', 'Password'],
    ['capture', 'form filled'], ['click', 'Save'], ['capture', 'list after'],
  ]);
  assert.match(steps[1].value, /^E2E_/);
  assert.equal(steps[2].value, 'Food');
  assert.equal(steps[3].value, 'env:ANYE2E_SECRET');
  assert.equal(steps[0].path, '/benefits/new');
});

test('a basic run records no steps', () => {
  const r = runFixtureSpecs({ baseURL: app.baseURL, mode: 'basic', specs: 'test/fixtures/pw/guide.spec.js' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(stepsOf(resultsByTitle(r.report)['creates a benefit through the form']), null);
});

test('blur hides personal data and keeps what the test typed', async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(app.baseURL + '/benefits');
    await page.evaluate(() => { const p = document.createElement('p'); p.id = 'typed'; p.textContent = 'maria@acme.com'; document.body.append(p); });
    const n = await page.evaluate(inPageBlur, { typed: ['maria@acme.com'], mask: [] });
    assert.ok(n >= 1);
    const f = (sel) => page.evaluate((s) => getComputedStyle(document.querySelector(s)).filter, sel);
    assert.equal(await f('.owner'), 'blur(6px)');
    assert.equal(await f('#typed'), 'none');
  } finally {
    await browser.close();
  }
});

test('blur adds the project patterns, columns and selectors', async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent('<p id="acct">Conta 12345-6</p><p id="free">Saldo</p><b class="secret">x</b><table><thead><tr><th>Saldo</th><th>Tipo</th></tr></thead><tbody><tr><td id="bal">R$ 10,00</td><td id="kind">corrente</td></tr></tbody></table>');
    await page.evaluate(inPageBlur, { typed: [], mask: ['.secret'], patterns: ['\\b\\d{5}-\\d\\b'], columns: ['saldo'] });
    const f = (sel) => page.evaluate((s) => getComputedStyle(document.querySelector(s)).filter, sel);
    assert.deepEqual([await f('#acct'), await f('.secret'), await f('#bal'), await f('#free'), await f('#kind')], ['blur(6px)', 'blur(6px)', 'blur(6px)', 'none', 'none']);
  } finally {
    await browser.close();
  }
});

const SPEC = `import { test, expect } from 'anye2e';

test('creates a benefit @T9-R1', async ({ visit, page, step, stamp }) => {
  await visit('benefits.create');
  await page.getByLabel('Name').fill(stamp());
  await page.getByLabel('Category').selectOption('Food');
  await step.capture('form filled');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('h1')).toHaveText('Benefits');
  await step.capture('list after');
});

test('breaks on purpose', async ({ visit, page }) => {
  await visit('benefits.index');
  await expect(page.locator('h1')).toHaveText('Nope', { timeout: 500 });
});
`;

function project() {
  const p = e2eProject(app.baseURL, { specs: { 'e2e/specs/create.spec.ts': SPEC, 'e2e/requirements.yaml': 'requirements:\n  - { id: T9-R1, title: A new benefit appears in the list }\n' } });
  p.cli('map');
  p.commit('suite');
  p.cli('run', '--mode', 'medium', '--event', 'manual', '--all');
  return p;
}

test('export guide writes one HTML file, a PDF and anyguide steps from the passed tests', () => {
  const p = project();
  const r = p.cli('export', 'guide', '--json');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const out = JSON.parse(r.stdout.trim().split('\n').pop());
  assert.equal(out.schema, 'anye2e.guide/1');
  assert.ok(out.scenarios.includes('creates a benefit'), out.scenarios.join());
  assert.deepEqual(out.skipped, [{ title: 'breaks on purpose', status: 'failed' }]);
  const html = fs.readFileSync(path.join(p.dir, out.html), 'utf8');
  assert.match(html, /In <b>Name<\/b>, type <b>E2E_/);
  assert.match(html, /In <b>Category<\/b>, select <b>Food<\/b>/);
  assert.match(html, /Click <b>Save<\/b>/);
  assert.match(html, /<li><span class="n">1<\/span><span>Open <b>New benefit<\/b>/);
  assert.match(html, /<li><span class="n">4<\/span><span>Click <b>Save<\/b>/);
  assert.match(html, /A new benefit appears in the list/);
  assert.match(html, /<img src="data:image\/png;base64,/);
  assert.doesNotMatch(html, /breaks on purpose/);
  assert.doesNotMatch(html, /src="(?!data:)/);
  assert.equal(fs.readFileSync(path.join(p.dir, out.pdf)).subarray(0, 4).toString(), '%PDF');
  const steps = JSON.parse(fs.readFileSync(path.join(p.dir, out.steps.find((f) => f.endsWith('/creates-a-benefit.json'))), 'utf8'));
  assert.equal(steps.schema, 'anyguide.steps/1');
  assert.equal(steps.start, '/benefits/new');
  assert.deepEqual(steps.steps.map((s) => [s.action, s.target.name]), [['fill', 'Name'], ['select', 'Category'], ['click', 'Save']]);
  assert.equal(steps.result, 'A new benefit appears in the list');
});

test('a voice file writes the guide in another language', () => {
  const p = project();
  const voice = path.join(p.dir, 'pt.json');
  fs.writeFileSync(voice, JSON.stringify({ locale: 'pt-BR', templates: { fill: 'Em **{label}**, digite {value}.' }, labels: { title: 'Guia de teste' } }));
  const r = p.cli('export', 'guide', '--voice', voice, '--title', 'Benefícios', '--json');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const html = fs.readFileSync(path.join(p.dir, JSON.parse(r.stdout.trim().split('\n').pop()).html), 'utf8');
  assert.match(html, /Em <b>Name<\/b>, digite <b>E2E_/);
  assert.match(html, /<html lang="pt-BR">/);
  assert.match(html, /Benefícios/);
  assert.match(html, /Guia de teste/);
});

test('a theme is embedded whole: tokens, fonts and logo', () => {
  const p = project();
  const theme = path.join(p.dir, 'brand');
  fs.mkdirSync(path.join(theme, 'fonts'), { recursive: true });
  fs.writeFileSync(path.join(theme, 'theme.css'), '@font-face { font-family: "Brand"; src: url("fonts/brand.woff2"); }\n:root { --ug-accent: #123456; }\n');
  fs.writeFileSync(path.join(theme, 'fonts', 'brand.woff2'), 'font');
  fs.writeFileSync(path.join(theme, 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  const r = p.cli('export', 'guide', '--theme', theme, '--json');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const html = fs.readFileSync(path.join(p.dir, JSON.parse(r.stdout.trim().split('\n').pop()).html), 'utf8');
  assert.match(html, /--ug-accent: #123456/);
  assert.match(html, /url\("data:font\/woff2;base64,Zm9udA=="\)/);
  assert.match(html, /<img src="data:image\/svg\+xml;base64,/);
});

test('export flow writes a page per capture and the AnyFlow commands that join them', () => {
  const p = project();
  const r = p.cli('export', 'flow', '--json');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const out = JSON.parse(r.stdout.trim().split('\n').pop());
  assert.equal(out.schema, 'anye2e.flow/1');
  const flow = out.flows.find((f) => f.id === 'creates-a-benefit');
  assert.ok(flow && flow.screens >= 2, JSON.stringify(out.flows));
  const build = fs.readFileSync(path.join(p.dir, flow.dir, 'build.sh'), 'utf8');
  assert.match(build, /\$AF init --flow 'flows\/creates-a-benefit'/);
  assert.match(build, /\$AF add-edge --flow 'flows\/creates-a-benefit' --from s1 --to s2 --label '.*Save/);
  assert.match(fs.readFileSync(path.join(p.dir, flow.dir, 's1.html'), 'utf8'), /<img src="data:image\/png;base64,/);
});

test('export guide without a recorded run says so', () => {
  const p = e2eProject(app.baseURL);
  const r = p.cli('export', 'guide');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no run/);
});
