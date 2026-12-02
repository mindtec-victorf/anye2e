'use strict';
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { tmpDir } = require('./tmp');

const ROOT = path.join(__dirname, '../..');
const PW_CLI = path.join(ROOT, 'node_modules/@playwright/test/cli.js');

/** `(env?: Record<string, string>, script?: string) => Promise<{ baseURL: string, stop: () => void }>`: starts the fixture app script under test/fixtures/app (server.js by default) with the extra environment and resolves once it prints its port. */
function startApp(env = {}, script = 'server.js') {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'test/fixtures/app', script)], { env: { ...process.env, ...env } });
    child.stdout.on('data', (d) => {
      const m = /listening (\d+)/.exec(String(d));
      if (m) resolve({ baseURL: `http://127.0.0.1:${m[1]}`, stop: () => child.kill() });
    });
    child.on('error', reject);
  });
}

/** Runs Playwright on fixture specs with an AnyE2E runtime context and returns the parsed JSON report. */
function runFixtureSpecs({ baseURL, grep, mode = 'basic', data = 'adapter', specs = 'test/fixtures/pw/fixtures.spec.js', extraContext = {}, env = {} }) {
  const work = tmpDir();
  const ledger = path.join(work, 'ledger.jsonl');
  const context = { baseURL, mode, data, routesFile: path.join(ROOT, 'test/fixtures/app/routes.json'), ledger, ...extraContext };
  fs.writeFileSync(path.join(work, 'context.json'), JSON.stringify(context));
  const cfg = path.join(work, 'playwright.config.js');
  fs.writeFileSync(cfg, `module.exports = { testDir: ${JSON.stringify(ROOT)}, testMatch: ${JSON.stringify(specs)}, outputDir: ${JSON.stringify(path.join(work, 'out'))}, reporter: [['json', { outputFile: ${JSON.stringify(path.join(work, 'report.json'))} }]], use: { baseURL: ${JSON.stringify(baseURL)} }, workers: 1 };\n`);
  const args = [PW_CLI, 'test', '-c', cfg];
  if (grep) args.push('-g', grep);
  const res = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', env: { ...process.env, ANYE2E_CONTEXT: path.join(work, 'context.json'), ANYE2E_TOKEN: 'secret', ...env } });
  const report = fs.existsSync(path.join(work, 'report.json')) ? JSON.parse(fs.readFileSync(path.join(work, 'report.json'), 'utf8')) : null;
  return { status: res.status, stdout: res.stdout, stderr: res.stderr, report, ledger, work };
}

/** Flattens a Playwright JSON report into its test results keyed by title. */
function resultsByTitle(report) {
  const out = {};
  const walk = (suite) => {
    for (const s of suite.suites || []) walk(s);
    for (const spec of suite.specs || []) out[spec.title] = spec.tests[0].results[0];
  };
  for (const s of report.suites) walk(s);
  return out;
}

module.exports = { startApp, runFixtureSpecs, resultsByTitle, ROOT };
