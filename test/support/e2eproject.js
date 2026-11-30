'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { tmpDir } = require('./tmp');

const ROOT = path.join(__dirname, '../..');
const BIN = path.join(ROOT, 'packages/core/bin/anye2e.js');

/** Builds a git project wired to the fixture app, with AnyE2E and Playwright resolvable from it. */
function e2eProject(baseURL, { config = '', specs = {} } = {}) {
  const dir = tmpDir({
    'anye2e.config.mjs': `export default { baseURL: ${JSON.stringify(baseURL)}, hosts: ['127.0.0.1', 'localhost'], adapter: { routes: 'node routes.js' }, profiles: { admin: { user: 'admin' } }${config} };\n`,
    'routes.js': `process.stdout.write(require('fs').readFileSync(${JSON.stringify(path.join(ROOT, 'test/fixtures/app/routes.json'))}, 'utf8'));\n`,
    'composer.json': '{"autoload":{"psr-4":{"App\\\\":"app/"}}}',
    'README.md': 'demo\n',
    '.gitignore': '.anye2e/\nnode_modules/\n',
    'app/Http/Controllers/BenefitController.php': "<?php\n\nnamespace App\\Http\\Controllers;\n\nclass BenefitController\n{\n}\n",
    'app/Http/Controllers/ReportController.php': "<?php\n\nnamespace App\\Http\\Controllers;\n\nclass ReportController\n{\n}\n",
    'e2e/specs/benefits.spec.ts': "import { test, expect } from 'anye2e';\n\ntest('lists benefits @T1-R1', async ({ visit, page, step }) => {\n  await visit('benefits.index');\n  await step.capture('list');\n  await expect(page.locator('h1')).toHaveText('Benefits');\n});\n",
    'e2e/specs/edit.spec.ts': "import { test, expect } from 'anye2e';\n\ntest('edits a benefit', async ({ visit, page }) => {\n  await visit('benefits.edit', { id: 3 });\n  await expect(page.locator('h1')).toHaveText('Edit 3');\n});\n",
    ...specs,
  });
  fs.mkdirSync(path.join(dir, 'node_modules/@playwright'), { recursive: true });
  fs.symlinkSync(ROOT, path.join(dir, 'node_modules/anye2e'), 'junction');
  fs.symlinkSync(path.join(ROOT, 'node_modules/@playwright/test'), path.join(dir, 'node_modules/@playwright/test'), 'junction');
  const git = (...a) => execFileSync('git', a, { cwd: dir, stdio: 'pipe', encoding: 'utf8' });
  git('init', '-q', '-b', 'master');
  const commit = (msg = 'change') => { git('add', '-A'); git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', msg); };
  commit('base');
  git('tag', 'base');
  const cli = (...args) => spawnSync(process.execPath, [BIN, ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, ANYE2E_TOKEN: 'secret' } });
  const latest = () => path.join(dir, '.anye2e/runs', fs.readFileSync(path.join(dir, '.anye2e/runs/latest'), 'utf8').trim());
  return { dir, git, commit, cli, latest };
}

module.exports = { e2eProject };
