'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { tmpDir } = require('./support/tmp');
const { DEFAULTS } = require('../packages/core/src/config');
const { writePlaywrightConfig } = require('../packages/core/src/runner/playwright');

/** Writes the generated Playwright config for a given AnyE2E config and loads it. */
function generated(playwright = {}) {
  const runDir = tmpDir();
  const file = writePlaywrightConfig({ config: { ...DEFAULTS, cwd: runDir, baseURL: 'http://localhost', playwright }, mode: 'basic', runDir });
  return require(file);
}

test('assertions time out after 2 seconds by default', () => {
  assert.equal(generated().expect.timeout, 2000);
});

test('the project can override the assertion timeout', () => {
  assert.equal(generated({ expect: { timeout: 7000 } }).expect.timeout, 7000);
});

test('the generated config loads as CommonJS inside an ES module project', () => {
  const runDir = tmpDir({ 'package.json': '{"type":"module"}' });
  const file = writePlaywrightConfig({ config: { ...DEFAULTS, cwd: runDir, baseURL: 'http://localhost' }, mode: 'basic', runDir });
  const res = require('child_process').spawnSync(process.execPath, ['--input-type=module', '-e', `import(${JSON.stringify(require('url').pathToFileURL(file).href)}).then((m) => console.log(m.default.expect.timeout))`], { encoding: 'utf8' });
  assert.equal(res.stdout.trim(), '2000', res.stderr);
});
