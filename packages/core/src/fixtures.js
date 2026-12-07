'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const base = require('@playwright/test');
const { runtimeContext } = require('./context');
const { recorderScript } = require('./guide/recorder');
const { inPageBlur, inPageUnblur } = require('./guide/blur');
const { installVitals } = require('./vitals');
const { hermeticFixtures } = require('./hermetic');

/** Turns a path or title into a file-name-safe slug. */
function slug(text) {
  return text.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
}

/** Fills the {param} and {param?} placeholders of a route URI. */
function fillUri(uri, params = {}) {
  return uri.replace(/\{(\w+)(\?)?\}/g, (_, key, optional) => {
    if (params[key] !== undefined) return encodeURIComponent(params[key]);
    if (optional) return '';
    throw new Error(`missing route parameter "${key}" for ${uri}`);
  }).replace(/\/+$/, '') || '/';
}

/** Parses a Server-Timing header into its metric entries. */
function parseServerTiming(header) {
  if (!header) return [];
  return header.split(',').map((part) => {
    const [name, ...params] = part.trim().split(';').map((s) => s.trim());
    const entry = { name, dur: null, desc: '' };
    for (const p of params) {
      const eq = p.indexOf('=');
      const k = eq < 0 ? p : p.slice(0, eq);
      const val = eq < 0 ? '' : p.slice(eq + 1).replace(/^"|"$/g, '');
      if (k === 'dur') entry.dur = Number(val);
      if (k === 'desc') entry.desc = val;
    }
    return entry;
  }).filter((e) => e.name);
}

let stampCount = 0;

/** Builds a sortable stamp from the time to the millisecond, the worker, a per-worker counter and two random hex characters. */
function newStamp() {
  const d = new Date();
  const p = (n, w = 2) => String(n).padStart(w, '0');
  stampCount += 1;
  const date = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
  const time = `${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  return `E2E_${date}_${time}_${p(d.getMilliseconds(), 3)}_w${process.env.TEST_WORKER_INDEX || 0}n${p(stampCount)}${crypto.randomBytes(1).toString('hex')}`;
}

/** Posts JSON outside the browser and Playwright tracing, so headers such as the adapter token never reach a trace. */
function postJson(url, body, headers, insecure) {
  const client = url.protocol === 'https:' ? require('https') : require('http');
  const payload = JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const req = client.request(url, { method: 'POST', rejectUnauthorized: !insecure, headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload), ...headers } }, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('error', reject);
    req.end(payload);
  });
}

/** Appends a created record to the run ledger. */
function appendLedger(model, id) {
  const { ledger } = runtimeContext();
  if (ledger) fs.appendFileSync(ledger, `${JSON.stringify({ model, id })}\n`);
}

/** Reads the prepared profile sessions of the run, or an empty record when none were prepared. */
function sessions() {
  const file = runtimeContext().sessionsFile;
  return file && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
}

/** `(session: { storageState?: string, authorization?: string|null }|undefined, baseURL: string) => Record<string, string>`: returns the headers carrying a profile session's credentials: `authorization` when the session has a bearer token, else a `cookie` header from the storage-state cookies whose domain is the base URL host or a parent of it (path, expiry and secure flag unchecked), else none. */
function credentialsOf(session, baseURL) {
  if (!session) return {};
  if (session.authorization) return { authorization: session.authorization };
  if (!session.storageState || !fs.existsSync(session.storageState)) return {};
  const host = new URL(baseURL).hostname;
  const cookies = (JSON.parse(fs.readFileSync(session.storageState, 'utf8')).cookies || []).filter((c) => {
    const domain = String(c.domain || '').replace(/^\./, '');
    return host === domain || host.endsWith(`.${domain}`);
  });
  return cookies.length ? { cookie: cookies.map((c) => `${c.name}=${c.value}`).join('; ') } : {};
}

/** Slows the CPU of every page of a browser context `rate` times, through the Chrome DevTools Protocol (`Emulation.setCPUThrottlingRate`), including pages opened later. The rate defaults to the run's `--cpu`. Does nothing for a rate of 1 or less, or outside Chromium. Projects with their own fixtures call it once per context. */
async function throttleCpu(context, rate = runtimeContext().cpu || 1) {
  const browser = context.browser();
  if (!(rate > 1) || !browser || browser.browserType().name() !== 'chromium') return;
  const apply = async (page) => (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate });
  context.on('page', (page) => void apply(page).catch(() => {}));
  await Promise.all(context.pages().map(apply));
}

const test = base.test.extend({
  ...hermeticFixtures(),
  cpu: [async ({ context }, use) => {
    await throttleCpu(context);
    await use();
  }, { auto: true }],

  failureShot: [async ({ page }, use, testInfo) => {
    await use();
    if (testInfo.status === testInfo.expectedStatus || page.isClosed() || runtimeContext().mode === 'full') return;
    const { selectors: mask = [], patterns = [], columns = [] } = runtimeContext().blur || {};
    const file = testInfo.outputPath('failure.png');
    await page.evaluate(inPageBlur, { typed: [], mask, patterns, columns }).catch(() => 0);
    await page.screenshot({ path: file, fullPage: true }).then(() => testInfo.attach('screenshot', { path: file, contentType: 'image/png' }), () => {});
  }, { auto: true }],

  profile: [null, { option: true }],

  storageState: async ({ profile }, use, testInfo) => {
    const all = sessions();
    const name = profile || Object.keys(all)[0];
    if (profile && !all[profile]) throw new Error(`profile "${profile}" has no prepared session; add it to "profiles" in anye2e.config.mjs`);
    if (name) testInfo.annotations.push({ type: 'profile', description: name });
    await use(name ? all[name].storageState : undefined);
  },

  contextOptions: async ({ contextOptions }, use, testInfo) => {
    if (runtimeContext().mode !== 'full') return use(contextOptions);
    const har = testInfo.outputPath('network.har');
    await use({ ...contextOptions, recordHar: { path: har } });
    if (fs.existsSync(har)) await testInfo.attach('anye2e-har', { path: har, contentType: 'application/json' });
  },

  sessionInit: [async ({ context, profile }, use, testInfo) => {
    const ctx = runtimeContext();
    const harDir = ctx.networkRecord || ctx.networkReplay;
    const har = harDir && path.join(harDir, `${slug(path.relative(ctx.cwd, testInfo.file))}--${slug(testInfo.titlePath.slice(1).join(' '))}.har`);
    const all = sessions();
    const name = profile || Object.keys(all)[0];
    if (name && all[name] && all[name].initScript) await context.addInitScript({ path: all[name].initScript });
    if (ctx.networkRecord) await context.routeFromHAR(har, { update: true, updateContent: 'embed' });
    else if (ctx.networkReplay) {
      if (!fs.existsSync(har)) throw new Error(`no recorded network for this test (${path.relative(ctx.cwd, har)}); run "npx anye2e run --record-network" against a live API`);
      await context.routeFromHAR(har, { notFound: 'abort' });
    }
    await use();
  }, { auto: true }],

  routes: [async ({}, use) => {
    await use(JSON.parse(fs.readFileSync(runtimeContext().routesFile, 'utf8')));
  }, { scope: 'worker' }],

  guideSteps: [async ({ page }, use, testInfo) => {
    if (runtimeContext().mode === 'basic') return use(null);
    const steps = [];
    await page.exposeBinding('__anye2eStep', (_src, ev) => { steps.push(ev); });
    await page.addInitScript({ content: recorderScript() });
    await use(steps);
    if (steps.length) await testInfo.attach('anye2e-steps', { body: JSON.stringify(steps), contentType: 'application/json' });
  }, { auto: true }],

  visit: async ({ page, routes, guideSteps }, use) => {
    await use(async (name, params) => {
      const route = routes.find((r) => r.name === name);
      if (!route) throw new Error(`unknown route "${name}"; check the route table with your adapter command`);
      const res = await page.goto(fillUri(route.uri, params), { waitUntil: 'load' });
      if (guideSteps) {
        const u = new URL(page.url());
        guideSteps.push({ action: 'goto', name: await page.title(), path: u.pathname + u.search });
      }
      return res;
    });
  },

  stamp: async ({}, use) => {
    await use(newStamp);
  },

  track: async ({}, use) => {
    await use(appendLedger);
  },

  data: async ({ profile }, use) => {
    await use({
      create: async (model, attributes = {}) => {
        const ctx = runtimeContext();
        if (ctx.data === 'ui') throw new Error("data.create is unavailable when data is 'ui'; create the record through the screen");
        const all = sessions();
        const headers = { ...credentialsOf(all[profile || Object.keys(all)[0]], ctx.baseURL), 'X-AnyE2E-Token': process.env.ANYE2E_TOKEN || '' };
        const res = await postJson(new URL('/_anye2e/factory', ctx.baseURL), { model, attributes }, headers, ctx.insecure === true);
        if (res.status < 200 || res.status >= 300) throw new Error(`data.create("${model}") failed with HTTP ${res.status}: ${res.body.slice(0, 200)}`);
        const rec = JSON.parse(res.body);
        appendLedger(model, rec.id);
        return rec;
      },
    });
  },

  step: async ({ page, guideSteps }, use, testInfo) => {
    await use({
      capture: async (label) => {
        if (runtimeContext().mode === 'basic') return;
        const file = testInfo.outputPath(`${String(testInfo.attachments.length).padStart(2, '0')}-${label.replace(/[^\w-]+/g, '-')}.png`);
        const typed = (guideSteps || []).filter((s) => s.value && !String(s.value).startsWith('env:')).map((s) => s.value);
        const { selectors: mask = [], patterns = [], columns = [] } = runtimeContext().blur || {};
        await page.evaluate(inPageBlur, { typed, mask, patterns, columns });
        await page.screenshot({ path: file, fullPage: true });
        await page.evaluate(inPageUnblur);
        await testInfo.attach(`capture:${label}`, { path: file, contentType: 'image/png' });
        if (guideSteps) guideSteps.push({ action: 'capture', label });
      },
    });
  },

  perf: [async ({ page }, use, testInfo) => {
    const requests = [];
    const pages = [];
    const pending = [];
    let closed = false;
    page.on('requestfinished', (req) => {
      if (closed) return;
      pending.push((async () => {
        try {
          const res = await req.response();
          const t = req.timing();
          const sizes = await req.sizes();
          const headers = res ? await res.allHeaders() : {};
          requests.push({
            url: req.url(),
            method: req.method(),
            status: res ? res.status() : 0,
            ttfbMs: t.responseStart >= 0 && t.requestStart >= 0 ? Math.round(t.responseStart - t.requestStart) : null,
            durationMs: t.responseEnd >= 0 ? Math.round(t.responseEnd) : null,
            bytes: sizes.responseBodySize,
            serverTiming: parseServerTiming(headers['server-timing']),
          });
        } catch (_) {
          requests.push({ url: req.url(), method: req.method(), status: 0, ttfbMs: null, durationMs: null, bytes: 0, serverTiming: [], incomplete: true });
        }
      })());
    });
    await page.exposeFunction('__anye2eReport', (v) => { pages.push(v); });
    await page.addInitScript(installVitals);
    await use();
    const last = await page.evaluate(() => window.__anye2eVitals).catch(() => null);
    if (last && !pages.some((p) => p.url === last.url && p.ttfbMs === last.ttfbMs)) pages.push(last);
    closed = true;
    await Promise.all(pending);
    await testInfo.attach('anye2e-perf', { body: JSON.stringify({ requests, pages }), contentType: 'application/json' });
  }, { auto: true }],
});

module.exports = { test, expect: base.expect, fillUri, parseServerTiming, newStamp, throttleCpu, hermeticFixtures };
