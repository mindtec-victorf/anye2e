'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawn } = require('child_process');
const { createApp, ROUTES } = require('./demo-app');

const ROOT = path.join(__dirname, '../../..');
const BIN = path.join(ROOT, 'packages/core/bin/anye2e.js');
const PORT = 4180;

const controller = (name, body = '') => `<?php\n\nnamespace App\\Http\\Controllers;\n\nclass ${name}\n{\n    public function index()\n    {\n${body}    }\n}\n`;
const spec = (title, route, heading) => `import { test, expect } from 'anye2e';\n\ntest('${title}', async ({ visit, page }) => {\n  await visit('${route}');\n  await expect(page.locator('h1')).toHaveText('${heading}');\n});\n`;

/** Writes the demo HR project: config, adapter route script, four controllers and four specs, committed on master with an origin/master ref. */
function makeProject(dir) {
  const files = {
    'anye2e.config.mjs': `export default { baseURL: 'http://127.0.0.1:${PORT}', adapter: { routes: 'node routes.js' }, data: 'ui', status: { publish: 'off' } };\n`,
    'routes.js': `process.stdout.write(${JSON.stringify(JSON.stringify(ROUTES))});\n`,
    'composer.json': '{"autoload":{"psr-4":{"App\\\\":"app/"}}}',
    '.gitignore': '.anye2e/\nnode_modules/\n',
    'app/Http/Controllers/DashboardController.php': controller('DashboardController'),
    'app/Http/Controllers/BenefitController.php': controller('BenefitController', '        return Benefit::with(\'plan\')->get();\n'),
    'app/Http/Controllers/ReportController.php': controller('ReportController'),
    'e2e/specs/dashboard.spec.ts': spec('shows the dashboard', 'dashboard', 'Dashboard'),
    'e2e/specs/benefits.spec.ts': spec('lists benefits', 'benefits.index', 'Benefits'),
    'e2e/specs/new-benefit.spec.ts': spec('opens the new benefit form', 'benefits.create', 'New benefit'),
    'e2e/specs/reports.spec.ts': spec('shows the reports', 'reports.index', 'Reports'),
  };
  for (const [rel, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), content);
  }
  fs.mkdirSync(path.join(dir, 'node_modules/@playwright'), { recursive: true });
  fs.symlinkSync(ROOT, path.join(dir, 'node_modules/anye2e'), 'dir');
  fs.symlinkSync(path.join(ROOT, 'node_modules/@playwright/test'), path.join(dir, 'node_modules/@playwright/test'), 'dir');
  const git = (...a) => execFileSync('git', ['-c', 'user.email=demo@example.com', '-c', 'user.name=demo', ...a], { cwd: dir, stdio: 'pipe', encoding: 'utf8' });
  git('init', '-q', '-b', 'master');
  return git;
}

/** Runs one command in the demo project and resolves with its combined output. */
function sh(dir, cmd) {
  return new Promise((resolve) => {
    const p = spawn('sh', ['-c', `${cmd} 2>&1`], { cwd: dir, env: { ...process.env, CI: '', GITHUB_EVENT_NAME: '', FORCE_COLOR: '0', PATH: `${path.join(dir, 'bin')}${path.delimiter}${process.env.PATH}` } });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.on('exit', () => resolve(out.replace(/\n+$/, '')));
  });
}

/** Builds the demo project, records a baseline full run, introduces an N+1 query in one controller and captures the commands shown in the GIF. */
async function capture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anye2e-demo-'));
  const git = makeProject(dir);
  fs.mkdirSync(path.join(dir, 'bin'));
  fs.writeFileSync(path.join(dir, 'bin/anye2e'), `#!/bin/sh\nexec "${process.execPath}" "${BIN}" "$@"\n`, { mode: 0o755 });
  const server = createApp(dir);
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  try {
    await sh(dir, 'anye2e map');
    git('add', '-A');
    git('commit', '-qm', 'suite');
    git('update-ref', 'refs/remotes/origin/master', 'HEAD');
    const baseline = await sh(dir, 'anye2e run --all');
    if (!/4 passed/.test(baseline)) throw new Error(`baseline run failed:\n${baseline}`);
    git('checkout', '-qb', 'feature/benefit-plans');
    fs.writeFileSync(path.join(dir, 'app/Http/Controllers/BenefitController.php'), controller('BenefitController', '        $benefits = Benefit::all();\n        foreach ($benefits as $b) {\n            $b->plan;\n        }\n        return $benefits;\n'));
    git('commit', '-qam', 'show the plan of each benefit');
    const steps = [];
    for (const cmd of ['git diff --stat origin/master', 'anye2e impact', 'anye2e run']) {
      steps.push({ cmd: cmd.startsWith('anye2e') ? `npx ${cmd}` : cmd, out: (await sh(dir, cmd)).split(dir).join('.') });
    }
    return steps;
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

module.exports = { capture };

if (require.main === module) capture().then((s) => console.log(JSON.stringify(s, null, 1)), (e) => { console.error(e); process.exit(1); });
