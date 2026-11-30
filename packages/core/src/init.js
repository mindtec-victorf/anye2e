'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { preflight, hasLaravelAdapter } = require('./preflight');

const TEMPLATES = path.join(__dirname, '../templates');
const REPO_URL = 'github.com/mindtec-victorf/anye2e';

const STACKS = {
  laravel: {
    detect: (cwd) => fs.existsSync(path.join(cwd, 'artisan')) && fs.existsSync(path.join(cwd, 'composer.json')),
    baseURL: 'http://localhost:8000',
    routes: "'php artisan anye2e:routes'",
    nativeRoutes: "'php artisan route:list --json'",
    sources: ['app', 'resources'],
    global: ['composer.lock', 'package-lock.json', 'routes/**', 'config/**', 'bootstrap/**'],
    steps: [
      '      - uses: shivammathur/setup-php@eb7c497e18156a6bbabfef1d3a82760b9eda3962',
      '        with:',
      "          php-version: '8.3'",
      '      - run: composer install --no-interaction --prefer-dist',
      '      - run: cp .env.example .env && php artisan key:generate',
      '      - run: {{PREPARE}}',
      '      - run: php artisan serve --port=8000 > /dev/null 2>&1 &',
    ],
  },
  node: {
    detect: (cwd) => fs.existsSync(path.join(cwd, 'package.json')),
    baseURL: 'http://localhost:3000',
    routes: 'null',
    sources: ['src', 'app', 'lib'],
    global: ['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock'],
    steps: [],
  },
  django: {
    detect: (cwd) => fs.existsSync(path.join(cwd, 'manage.py')),
    baseURL: 'http://localhost:8000',
    routes: 'null',
    sources: ['.'],
    global: ['requirements.txt', 'poetry.lock'],
    steps: [],
  },
  generic: { detect: () => true, baseURL: 'http://localhost:8080', routes: 'null', sources: ['src', 'app', 'lib'], global: [], steps: [] },
};

/** Detects the stack of a project from its marker files. */
function detectStack(cwd) {
  return Object.keys(STACKS).find((k) => STACKS[k].detect(cwd));
}

/** Writes a file unless it already exists, reporting what happened. */
function writeOnce(cwd, rel, content, log, mode) {
  const file = path.join(cwd, rel);
  if (fs.existsSync(file)) { log(`kept ${rel}`); return false; }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, mode ? { mode } : undefined);
  log(`created ${rel}`);
  return true;
}

/** Reads a template and fills its placeholders. */
function template(name, values = {}) {
  return Object.entries(values).reduce((s, [k, v]) => s.split(`{{${k}}}`).join(v), fs.readFileSync(path.join(TEMPLATES, name), 'utf8'));
}

/** Guesses owner/repo from the origin remote, or returns placeholders. */
function ownerRepo(cwd) {
  const url = spawnSync('git', ['remote', 'get-url', 'origin'], { cwd, encoding: 'utf8' }).stdout.trim();
  const m = /github\.com[:/]([^/]+)\/(.+?)(\.git)?$/.exec(url);
  return m ? `${m[1]}/${m[2]}` : '<owner>/<repo>';
}

/** Scaffolds AnyE2E in a project: config, example spec, requirements, gitignore, and the CI workflow or pre-push hook. */
function initProject(cwd, { runOn = 'local', hook = false, log = (l) => process.stdout.write(`${l}\n`) } = {}) {
  const stackName = detectStack(cwd);
  const stack = STACKS[stackName];
  const adapter = stackName === 'laravel' ? hasLaravelAdapter(cwd) : stack.routes !== 'null';
  const routes = stackName === 'laravel' && !adapter ? stack.nativeRoutes : stack.routes;
  const list = (a) => `[${a.map((x) => `'${x}'`).join(', ')}]`;
  writeOnce(cwd, 'anye2e.config.mjs', template('anye2e.config.mjs', { BASE_URL: stack.baseURL, RUN_ON: runOn, DATA: adapter ? 'adapter' : 'ui', ROUTES: routes, SOURCES: list(stack.sources), GLOBAL: list(stack.global) }), log);
  writeOnce(cwd, 'e2e/specs/example.spec.ts', template('example.spec.ts'), log);
  writeOnce(cwd, 'e2e/requirements.yaml', template('requirements.yaml'), log);
  const gi = path.join(cwd, '.gitignore');
  const current = fs.existsSync(gi) ? fs.readFileSync(gi, 'utf8') : '';
  if (!current.split('\n').some((l) => l.trim() === '.anye2e/')) {
    fs.writeFileSync(gi, `${current}${current && !current.endsWith('\n') ? '\n' : ''}.anye2e/\n`);
    log('added .anye2e/ to .gitignore');
  }
  if (runOn === 'ci') {
    writeOnce(cwd, '.github/workflows/anye2e.yml', template('workflow.yml', { STACK_STEPS: stack.steps.join('\n').replace('{{PREPARE}}', adapter ? 'php artisan anye2e:prepare' : 'php artisan migrate --force') }), log);
  } else if (hook) {
    writeOnce(cwd, '.git/hooks/pre-push', template('pre-push'), log, 0o755);
  } else {
    log('run "npx anye2e init --hook" to run affected specs before every push');
  }
  const body = JSON.stringify({ required_status_checks: { strict: true, contexts: ['anye2e/full'] }, enforce_admins: false, required_pull_request_reviews: null, restrictions: null });
  log(`\nTo require the anye2e/full proof before merging into master, an admin can run:\n  gh api -X PUT repos/${ownerRepo(cwd)}/branches/master/protection --input - <<< '${body}'`);
  if (stack.routes === 'null') log(`\nNo official adapter for ${stackName} yet. The e2e skill can build one in e2e/adapter/ following docs/adapter-contract.md; contributions are welcome at ${REPO_URL}.`);
  log('');
  for (const c of preflight(cwd).filter((x) => !x.ok && !x.dismissed)) log(`pending  ${c.id} — ${c.message}\n         install: ${c.fix}\n         not now: npx anye2e preflight --dismiss ${c.id}`);
  return { stack: stackName };
}

module.exports = { initProject, detectStack };
