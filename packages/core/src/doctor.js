'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { checkMap } = require('./map');
const { loadRouteTable } = require('./routes');
const { trackedUnder } = require('./git');

/** Runs one check and converts its outcome or error into a report line. */
async function check(name, fn) {
  try {
    const res = await fn();
    return { name, level: res && res.level ? res.level : 'ok', detail: res && res.detail ? res.detail : '' };
  } catch (e) {
    return { name, level: 'fail', detail: e.message };
  }
}

/** Throws with a message when a condition does not hold. */
function must(cond, message) {
  if (!cond) throw new Error(message);
}

/** Checks the local environment: Node, Playwright, Chromium, impact map, git hygiene and the GitHub CLI. */
async function environmentChecks(config) {
  return Promise.all([
    check('node', () => {
      const [maj, min] = process.versions.node.split('.').map(Number);
      must(maj > 22 || (maj === 22 && min >= 13), `Node ${process.versions.node} is older than 22.13`);
      return { detail: process.versions.node };
    }),
    check('playwright', () => {
      const pw = require(require.resolve('@playwright/test', { paths: [config.cwd] }));
      must(fs.existsSync(pw.chromium.executablePath()), 'Chromium is not installed; run "npx playwright install chromium"');
      return { detail: require(require.resolve('@playwright/test/package.json', { paths: [config.cwd] })).version };
    }),
    check('impact map', async () => {
      if (!config.adapter.routes) return { level: 'warn', detail: 'no adapter configured; affected runs fall back to tags or all' };
      const res = await checkMap(config);
      if (res.missing) return { level: 'warn', detail: 'no anye2e.map.json yet; run "npx anye2e map" and commit it' };
      must(res.fresh, `anye2e.map.json is stale: ${res.changed.join(', ')}; run "npx anye2e map"`);
    }),
    check('git hygiene', () => {
      const tracked = trackedUnder(config.outDir, config.cwd);
      must(!tracked.length, `run artifacts are tracked by git: ${tracked.join(', ')}; remove them with "git rm -r --cached ${config.outDir}"`);
    }),
    check('gh', () => {
      const res = spawnSync('gh', ['--version'], { encoding: 'utf8' });
      if (res.error) return { level: 'warn', detail: 'GitHub CLI not found; commit statuses will not be published' };
      return { detail: res.stdout.split('\n')[0] };
    }),
  ]);
}

/** Posts to an adapter test route and returns the HTTP status. */
async function post(baseURL, route, token) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers['x-anye2e-token'] = token;
  const res = await fetch(new URL(route, baseURL), { method: 'POST', headers, body: JSON.stringify({ model: 'User', attributes: {} }) });
  return res.status;
}

/** `(config: Config) => Promise<Array<{ name: string, level: 'ok'|'warn'|'fail', detail: string }>>`: checks the adapter contract: the route table, the test routes the config uses (factory for data 'adapter', login for auth 'app') refusing a missing token and answering a valid one (2xx, or 422 from the factory), and their absence on the production probe. */
async function adapterChecks(config) {
  const token = config.adapter.token || process.env.ANYE2E_TOKEN;
  const testRoutes = [config.data !== 'ui' && '/_anye2e/factory', config.auth.provider === 'app' && '/_anye2e/login'].filter(Boolean);
  const checks = [
    check('adapter route table', async () => {
      const routes = await loadRouteTable(config);
      const named = routes.filter((r) => r.name && r.file && fs.existsSync(path.join(config.cwd, r.file)));
      must(named.length > 0, 'route table has no named route pointing to an existing file');
      return { detail: `${routes.length} routes, ${named.length} named with files` };
    }),
    check('adapter test routes answer with token', async () => {
      for (const route of testRoutes) {
        const status = await post(config.baseURL, route, token);
        must((status >= 200 && status < 300) || (status === 422 && route === '/_anye2e/factory'), `${route} answered ${status} with the token`);
      }
    }),
    check('adapter token enforced', async () => {
      for (const route of testRoutes) {
        const status = await post(config.baseURL, route, null);
        must(status === 401 || status === 403, `${route} answered ${status} without the token`);
      }
    }),
  ];
  if (config.adapter.productionProbe) {
    checks.push(check('adapter absent on production probe', async () => {
      for (const route of testRoutes) {
        const status = await post(config.adapter.productionProbe, route, token);
        must(status === 404, `${route} answered ${status} on ${config.adapter.productionProbe}; test routes must not exist there`);
      }
    }));
  }
  return Promise.all(checks);
}

module.exports = { environmentChecks, adapterChecks };
