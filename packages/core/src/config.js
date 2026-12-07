'use strict';
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { ConfigError } = require('./errors');

const CONFIG_FILE = 'anye2e.config.mjs';

const DEFAULTS = Object.freeze({
  runner: 'playwright',
  runOn: 'local',
  specs: 'e2e/specs',
  requirements: { file: 'e2e/requirements.yaml', unitReports: [], gate: null },
  map: 'anye2e.map.json',
  outDir: '.anye2e',
  hosts: ['localhost', '127.0.0.1', '*.test', '*.localhost'],
  events: { 'pr:master': 'all', pr: 'affected', push: 'affected', manual: 'affected' },
  impact: { unmapped: 'tagged-then-all', global: [], ignore: [], always: [], curated: null, sources: ['app', 'src', 'resources', 'lib'] },
  profiles: {},
  auth: { provider: 'app', anyssoConfig: null },
  data: 'adapter',
  modes: { default: 'basic' },
  perf: { budgets: {}, failOnBudget: false, regressionThreshold: 0.25 },
  adapter: { routes: null, token: null, productionProbe: null },
  network: { replay: null },
  recordings: { dir: null, ignore: [] },
  blur: { selectors: [], patterns: [], columns: [] },
  budget: { minutes: null },
  linux: { cpus: 2, memory: '3g' },
  insecure: false,
  playwright: {},
  playwrightConfig: null,
  status: { context: 'anye2e/full', reportUrl: null, publish: 'auto' },
  environments: {},
});

const ENUMS = {
  runner: ['playwright'],
  runOn: ['local', 'ci'],
  data: ['adapter', 'ui'],
  'impact.unmapped': ['tagged-then-all', 'all', 'none'],
  'auth.provider': ['app', 'anysso'],
  'modes.default': ['basic', 'medium', 'full'],
};

/** Returns the user configuration unchanged, as the typed entry point of anye2e.config.mjs. */
function defineConfig(user) {
  return user;
}

/** Merges plain objects recursively, letting arrays and scalars from the override win. */
function merge(base, override) {
  const out = { ...base };
  for (const [k, v] of Object.entries(override || {})) {
    const plain = v && typeof v === 'object' && !Array.isArray(v);
    out[k] = plain && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k]) ? merge(base[k], v) : v;
  }
  return out;
}

/** Reads a dotted key from an object. */
function pick(obj, key) {
  return key.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
}

/** Rejects configurations whose values fall outside the supported set. */
function validate(cfg) {
  for (const [key, allowed] of Object.entries(ENUMS)) {
    const v = pick(cfg, key);
    if (!allowed.includes(v)) throw new ConfigError(`${key} must be one of ${allowed.join(', ')} (got ${JSON.stringify(v)})`);
  }
  let url;
  try { url = new URL(cfg.baseURL); } catch (_) { throw new ConfigError(`baseURL must be an absolute http(s) URL (got ${JSON.stringify(cfg.baseURL)})`); }
  if (!/^https?:$/.test(url.protocol)) throw new ConfigError(`baseURL must use http or https (got ${url.protocol})`);
  if (typeof cfg.requirements === 'string') cfg.requirements = { ...DEFAULTS.requirements, file: cfg.requirements };
  return cfg;
}

/** Loads anye2e.config.mjs from a directory, applies defaults and the selected environment, and validates it. */
async function loadConfig(cwd, { env } = {}) {
  const file = path.join(cwd, CONFIG_FILE);
  if (!fs.existsSync(file)) throw new ConfigError(`${CONFIG_FILE} not found in ${cwd}; run "npx anye2e init"`);
  const mod = await import(`${pathToFileURL(file).href}?t=${fs.statSync(file).mtimeMs}`);
  let cfg = merge(DEFAULTS, mod.default || {});
  if (env) {
    if (!cfg.environments[env]) throw new ConfigError(`environment "${env}" is not defined in ${CONFIG_FILE}`);
    cfg = merge(cfg, cfg.environments[env]);
  }
  cfg.cwd = cwd;
  cfg.env = env || null;
  return validate(cfg);
}

module.exports = { CONFIG_FILE, DEFAULTS, defineConfig, loadConfig, ConfigError };
