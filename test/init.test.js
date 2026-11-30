'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync, execFileSync } = require('child_process');
const { tmpDir } = require('./support/tmp');

const BIN = path.join(__dirname, '../packages/core/bin/anye2e.js');
const FAKE_BIN = path.join(__dirname, 'fixtures/bin');

/** Creates a git repository with the given files. */
function repo(files) {
  const dir = tmpDir(files);
  execFileSync('git', ['init', '-q', '-b', 'master'], { cwd: dir });
  return dir;
}

/** Runs init in a directory with the fake gh on PATH, returning the result and the gh calls. */
function init(dir, ...args) {
  const log = path.join(tmpDir(), 'gh.jsonl');
  const res = spawnSync(process.execPath, [BIN, 'init', ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, PATH: `${FAKE_BIN}${path.delimiter}${process.env.PATH}`, FAKE_GH_LOG: log } });
  return { ...res, ghCalls: fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '' };
}

const LARAVEL = { artisan: '', 'composer.json': '{"require":{"laravel/framework":"^10.0"}}' };
const LARAVEL_ADAPTER = { artisan: '', 'composer.json': '{"require":{"laravel/framework":"^10.0"},"require-dev":{"anye2e/laravel":"^1.0"}}' };

test('init without the adapter package uses native routes and reports the preflight', () => {
  const dir = repo(LARAVEL);
  const res = init(dir);
  const cfg = fs.readFileSync(path.join(dir, 'anye2e.config.mjs'), 'utf8');
  assert.match(cfg, /routes: 'php artisan route:list --json'/);
  assert.match(cfg, /data: 'ui'/);
  assert.match(res.stdout, /pending +laravel-adapter/);
  assert.match(res.stdout, /composer require --dev anye2e\/laravel/);
});

test('init writes laravel config and keeps existing files', () => {
  const dir = repo({ ...LARAVEL_ADAPTER, 'e2e/requirements.yaml': 'requirements: []\n' });
  const res = init(dir);
  assert.equal(res.status, 0, res.stderr);
  const cfg = fs.readFileSync(path.join(dir, 'anye2e.config.mjs'), 'utf8');
  assert.match(cfg, /routes: 'php artisan anye2e:routes'/);
  assert.match(cfg, /data: 'adapter'/);
  assert.match(cfg, /'routes\/\*\*'/);
  assert.match(cfg, /runOn: 'local'/);
  assert.ok(fs.existsSync(path.join(dir, 'e2e/specs/example.spec.ts')));
  assert.equal(fs.readFileSync(path.join(dir, 'e2e/requirements.yaml'), 'utf8'), 'requirements: []\n');
  assert.match(res.stdout, /kept e2e\/requirements\.yaml/);
});

test('init appends gitignore once', () => {
  const dir = repo({ ...LARAVEL, '.gitignore': 'vendor/\n' });
  init(dir);
  init(dir);
  assert.equal(fs.readFileSync(path.join(dir, '.gitignore'), 'utf8'), 'vendor/\n.anye2e/\n');
});

test('init ci without the adapter migrates instead of calling the adapter', () => {
  const dir = repo(LARAVEL);
  init(dir, '--run-on', 'ci');
  const wf = fs.readFileSync(path.join(dir, '.github/workflows/anye2e.yml'), 'utf8');
  assert.match(wf, /php artisan migrate --force/);
  assert.doesNotMatch(wf, /anye2e:prepare/);
});

test('init ci writes the workflow', () => {
  const dir = repo(LARAVEL_ADAPTER);
  init(dir, '--run-on', 'ci');
  const wf = fs.readFileSync(path.join(dir, '.github/workflows/anye2e.yml'), 'utf8');
  assert.match(wf, /npx anye2e run/);
  assert.match(wf, /php artisan anye2e:prepare/);
  assert.match(fs.readFileSync(path.join(dir, 'anye2e.config.mjs'), 'utf8'), /runOn: 'ci'/);
});

test('init local offers the hook and installs it with --hook', () => {
  const dir = repo(LARAVEL);
  assert.match(init(dir).stdout, /--hook/);
  assert.ok(!fs.existsSync(path.join(dir, '.git/hooks/pre-push')));
  init(dir, '--hook');
  const hook = path.join(dir, '.git/hooks/pre-push');
  assert.match(fs.readFileSync(hook, 'utf8'), /npx anye2e run --event push/);
  if (process.platform !== 'win32') assert.ok(fs.statSync(hook).mode & 0o100);
});

test('init prints the branch protection command without executing gh', () => {
  const dir = repo(LARAVEL);
  const res = init(dir);
  assert.match(res.stdout, /gh api -X PUT repos\/<owner>\/<repo>\/branches\/master\/protection/);
  assert.match(res.stdout, /anye2e\/full/);
  assert.equal(res.ghCalls, '');
});

test('init generic stack prints the adapter message', () => {
  const dir = repo({ Gemfile: '' });
  const res = init(dir);
  assert.match(res.stdout, /No official adapter for generic yet/);
  assert.match(res.stdout, /github\.com\/mindtec-victorf\/anye2e/);
  assert.match(fs.readFileSync(path.join(dir, 'anye2e.config.mjs'), 'utf8'), /routes: null/);
});

test('workflow pins third-party actions and scopes secrets to the run step', () => {
  const dir = repo(LARAVEL_ADAPTER);
  init(dir, '--run-on', 'ci');
  const wf = fs.readFileSync(path.join(dir, '.github/workflows/anye2e.yml'), 'utf8');
  assert.match(wf, /shivammathur\/setup-php@[0-9a-f]{40}/);
  const runStep = wf.slice(wf.indexOf('- run: npx anye2e run'));
  assert.ok(wf.indexOf('ANYE2E_TOKEN') > wf.indexOf('- run: npx anye2e run'));
  assert.match(runStep, /ANYE2E_TOKEN: \$\{\{ secrets\.ANYE2E_TOKEN \}\}/);
});
