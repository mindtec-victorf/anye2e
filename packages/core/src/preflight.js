'use strict';
const fs = require('fs');
const path = require('path');

const DEFAULT_HOURS = 8;

/** Tells whether a directory is a Laravel application. */
function isLaravel(cwd) {
  return fs.existsSync(path.join(cwd, 'artisan')) && fs.existsSync(path.join(cwd, 'composer.json'));
}

/** Tells whether the Laravel adapter package is required or installed in a project. */
function hasLaravelAdapter(cwd) {
  if (fs.existsSync(path.join(cwd, 'vendor/anye2e/laravel'))) return true;
  const json = JSON.parse(fs.readFileSync(path.join(cwd, 'composer.json'), 'utf8'));
  return Boolean((json.require || {})['anye2e/laravel'] || (json['require-dev'] || {})['anye2e/laravel']);
}

/** Reads the preflight state file of a project. */
function readState(cwd, outDir) {
  const file = path.join(cwd, outDir, 'preflight.json');
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { dismissed: {} };
}

/** Silences a pending check for a number of hours, recording it in the gitignored output directory. */
function dismiss(cwd, id, { hours = DEFAULT_HOURS, outDir = '.anye2e' } = {}) {
  const state = readState(cwd, outDir);
  state.dismissed[id] = new Date(Date.now() + hours * 3600 * 1000).toISOString();
  fs.mkdirSync(path.join(cwd, outDir), { recursive: true });
  fs.writeFileSync(path.join(cwd, outDir, 'preflight.json'), JSON.stringify(state, null, 2));
  return state.dismissed[id];
}

/** Checks what the project has installed for AnyE2E and reports each missing piece with its fix and whether it was dismissed; outside Laravel, a project with its own Playwright config needs no adapter. */
function preflight(cwd, { config = null, outDir = '.anye2e' } = {}) {
  const dismissed = readState(cwd, outDir).dismissed;
  const active = (id) => Boolean(dismissed[id] && new Date(dismissed[id]) > new Date());
  const checks = [];
  if (isLaravel(cwd)) {
    checks.push({
      id: 'laravel-adapter',
      ok: hasLaravelAdapter(cwd),
      message: 'the Laravel adapter adds test data, test login and query counts; without it AnyE2E reads routes from "php artisan route:list --json", creates data through the screen and needs a login through AnySSO or the screen',
      fix: 'composer config repositories.anye2e git https://github.com/mindtec-victorf/anye2e.git && composer require --dev anye2e/laravel:^1.1',
    });
  } else {
    checks.push({
      id: 'adapter',
      ok: Boolean(config && ((config.adapter && config.adapter.routes) || config.playwrightConfig)),
      message: 'no adapter for this stack yet; the e2e skill can build one following docs/adapter-contract.md, and until then affected runs fall back to tags or the whole suite',
      fix: 'build e2e/adapter/ and set adapter.routes in anye2e.config.mjs',
    });
  }
  return checks.map((c) => ({ ...c, dismissed: !c.ok && active(c.id) }));
}

module.exports = { preflight, dismiss, isLaravel, hasLaravelAdapter, DEFAULT_HOURS };
