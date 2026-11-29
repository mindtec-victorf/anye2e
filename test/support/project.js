'use strict';
const { execFileSync } = require('child_process');
const { tmpDir } = require('./tmp');

const ROUTES = [
  { name: 'benefits.index', uri: '/benefits', methods: ['GET'], file: 'app/Http/Controllers/BenefitController.php' },
  { name: 'benefits.edit', uri: '/benefits/{id}/edit', methods: ['GET'], file: 'app/Http/Controllers/BenefitController.php' },
  { name: 'reports.index', uri: '/reports', methods: ['GET'], file: 'app/Http/Controllers/ReportController.php' },
];

/** Builds a small Laravel-shaped project with an adapter route script, two specs and an initial commit. */
function project(extra = {}) {
  const dir = tmpDir({
    'anye2e.config.mjs': "export default { baseURL: 'http://localhost:8000', adapter: { routes: 'node routes.js' }, impact: { global: ['composer.lock'] } };\n",
    'routes.js': `process.stdout.write(${JSON.stringify(JSON.stringify(ROUTES))});\n`,
    'composer.json': '{"autoload":{"psr-4":{"App\\\\":"app/"}}}',
    'composer.lock': '{}',
    'app/Http/Controllers/BenefitController.php': "<?php\n\nnamespace App\\Http\\Controllers;\n\nuse App\\Models\\Benefit;\n\nclass BenefitController\n{\n}\n",
    'app/Http/Controllers/ReportController.php': "<?php\n\nnamespace App\\Http\\Controllers;\n\nclass ReportController\n{\n}\n",
    'app/Models/Benefit.php': "<?php\n\nnamespace App\\Models;\n\nclass Benefit\n{\n}\n",
    'app/Support/Orphan.php': "<?php\n\nnamespace App\\Support;\n\nclass Orphan\n{\n}\n",
    'e2e/specs/benefits.spec.ts': "import { test } from 'anye2e';\n\ntest('creates a benefit @T1-R1', async ({ visit }) => {\n  await visit('benefits.index');\n});\n",
    'e2e/specs/reports.spec.ts': "import { test } from 'anye2e';\n\ntest('lists reports', async ({ visit }) => {\n  await visit('reports.index');\n});\n",
    ...extra,
  });
  const git = (...a) => execFileSync('git', a, { cwd: dir, stdio: 'pipe', encoding: 'utf8' });
  git('init', '-q', '-b', 'master');
  const commit = (msg = 'change') => { git('add', '-A'); git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', msg); };
  commit('base');
  git('tag', 'base');
  return { dir, git, commit };
}

module.exports = { project, ROUTES };
