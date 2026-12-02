'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { DependencyError } = require('../errors');

const MODE_USE = {
  basic: { screenshot: 'only-on-failure', trace: 'retain-on-failure', video: 'off' },
  medium: { screenshot: 'only-on-failure', trace: 'retain-on-failure', video: 'off' },
  full: { screenshot: 'on', trace: 'on', video: 'on' },
};

/** Escapes a string for literal use inside a regular expression. */
function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Locates the Playwright Test CLI installed in the project. */
function playwrightCli(cwd) {
  for (const paths of [[cwd], [__dirname]]) {
    try { return require.resolve('@playwright/test/cli', { paths }); } catch (_) { continue; }
  }
  throw new DependencyError('@playwright/test is not installed; run "npm i -D @playwright/test" and "npx playwright install chromium"');
}

/** Writes the Playwright configuration of a run from the AnyE2E config and the chosen mode. */
function writePlaywrightConfig({ config, mode, runDir }) {
  const use = { ...(config.playwright.use || {}), baseURL: config.baseURL, ignoreHTTPSErrors: config.insecure === true, ...MODE_USE[mode] };
  const pw = {
    ...config.playwright,
    expect: { timeout: 2000, ...(config.playwright.expect || {}) },
    testDir: config.cwd,
    outputDir: path.join(runDir, 'artifacts'),
    globalSetup: require.resolve('../auth'),
    reporter: [['junit', { outputFile: path.join(runDir, 'junit.xml') }], [require.resolve('../reporter')], ['line']],
    use,
  };
  const file = path.join(runDir, 'playwright.config.cjs');
  fs.writeFileSync(file, `module.exports = ${JSON.stringify(pw, null, 2)};\n`);
  return file;
}

/** Starts Playwright Test on the selected spec files and returns the child process with a promise of its exit code. */
function runPlaywright({ config, files, mode, shard, runDir, contextFile, quiet }) {
  const cli = playwrightCli(config.cwd);
  const cfg = writePlaywrightConfig({ config, mode, runDir });
  const args = [cli, 'test', '-c', cfg, ...files.map((f) => `${escapeRegExp(f)}$`)];
  if (shard) args.push('--shard', shard);
  const child = spawn(process.execPath, args, { cwd: config.cwd, stdio: ['ignore', quiet ? 'pipe' : 'inherit', 'inherit'], env: { ...process.env, ANYE2E_CONTEXT: contextFile } });
  if (quiet) child.stdout.pipe(process.stderr);
  const done = new Promise((resolve) => child.on('close', (code) => resolve({ exitCode: code === null ? 1 : code })));
  return { child, done };
}

module.exports = { runPlaywright, writePlaywrightConfig, playwrightCli };
