'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { tmpDir } = require('./support/tmp');
const { loadConfig, defineConfig, ConfigError } = require('../packages/core/src/config');

test('defineConfig returns its input', () => {
  const cfg = { baseURL: 'http://localhost' };
  assert.equal(defineConfig(cfg), cfg);
});

test('loadConfig merges defaults', async () => {
  const dir = tmpDir({ 'anye2e.config.mjs': "export default { baseURL: 'http://localhost:8000' };\n" });
  const cfg = await loadConfig(dir);
  assert.equal(cfg.events.pr, 'affected');
  assert.equal(cfg.events['pr:master'], 'all');
  assert.equal(cfg.outDir, '.anye2e');
  assert.equal(cfg.runOn, 'local');
  assert.equal(cfg.baseURL, 'http://localhost:8000');
});

test('environments override', async () => {
  const dir = tmpDir({ 'anye2e.config.mjs': "export default { baseURL: 'http://localhost:8000', environments: { homolog: { baseURL: 'https://homolog.acme.com', data: 'ui', hosts: ['homolog.acme.com'] } } };\n" });
  const cfg = await loadConfig(dir, { env: 'homolog' });
  assert.equal(cfg.data, 'ui');
  assert.equal(cfg.baseURL, 'https://homolog.acme.com');
  assert.deepEqual(cfg.hosts, ['homolog.acme.com']);
});

test('unknown environment throws ConfigError', async () => {
  const dir = tmpDir({ 'anye2e.config.mjs': "export default { baseURL: 'http://localhost:8000' };\n" });
  await assert.rejects(loadConfig(dir, { env: 'staging' }), ConfigError);
});

test('invalid runOn throws ConfigError', async () => {
  const dir = tmpDir({ 'anye2e.config.mjs': "export default { baseURL: 'http://localhost:8000', runOn: 'cloud' };\n" });
  await assert.rejects(loadConfig(dir), (e) => e instanceof ConfigError && /runOn/.test(e.message));
});

test('non-http baseURL throws ConfigError', async () => {
  const dir = tmpDir({ 'anye2e.config.mjs': "export default { baseURL: 'ftp://localhost' };\n" });
  await assert.rejects(loadConfig(dir), ConfigError);
});

test('missing config file throws ConfigError', async () => {
  await assert.rejects(loadConfig(tmpDir()), (e) => e instanceof ConfigError && /anye2e\.config\.mjs not found/.test(e.message));
});

test('TLS verification stays on unless insecure is set', async () => {
  const dir = tmpDir({ 'anye2e.config.mjs': "export default { baseURL: 'https://localhost:8443' };\n" });
  assert.equal((await loadConfig(dir)).insecure, false);
});
