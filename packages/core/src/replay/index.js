'use strict';
const fs = require('fs');
const path = require('path');
const { canonical, take } = require('./match');
const { scrub } = require('./scrub');
const { assertRecordable } = require('../guard');
const { hermeticFixtures } = require('../hermetic');

/** The key of the test or hook in `info` across operating systems: its title path joined by ` › `, with `/` for every `\`. */
function ownerOf(info) {
  return info.titlePath.join(' › ').replaceAll('\\', '/');
}

const DEFAULTS = {
  split: (method, url, post, text, meta) => [{ k: `${method} ${url.pathname}${url.search}`, i: post, ...meta, b: text }],
  join: () => null,
  answer: () => undefined,
  isWrite: (e) => !/^(api:)?GET /.test(e.k) && !e.k.startsWith('cmd:'),
  sqlWrites: (s) => !/^\s*select\b/i.test(s.q),
  check: () => undefined,
  keep: () => new Set(),
  onContext: () => undefined,
};

/** A Playwright APIResponse look-alike answering with a recorded status, body and content type. */
function fakeResponse(url, status, body, contentType = 'application/json') {
  return {
    url: () => url, status: () => status, statusText: () => '', ok: () => status >= 200 && status < 300,
    headers: () => ({ 'content-type': contentType }), headersArray: () => [{ name: 'content-type', value: contentType }],
    text: async () => body.toString(), json: async () => JSON.parse(body.toString()), body: async () => Buffer.from(body), dispose: async () => undefined,
  };
}

/** Builds record-and-replay fixtures over Playwright Test: with `record` (by default, `ANYE2E_RECORD=1`), every API request of a context (and of `request`) goes to the server and is saved, scrubbed of tokens and personal data, to `<dir>/<spec path from root>.json`, only against a throwaway `baseURL`; without it, the requests are answered from that file in recording order (`take`), with the recorded delay and the clock set to the recording time, and what the recording lacks fails the test. `isApi(url)` chooses the requests to record; the other hooks adapt keys, answers and checks to the project's API and default to one entry per request keyed by method, path and query (`split`), no special answer (`join`, `answer`), any non-GET request as a write (`isWrite`), any SQL statement but a select as a write (`sqlWrites`), no output check (`check`), nothing kept from the scrub (`keep`) and nothing done to a new context (`onContext`); `sql` runs a statement when recording. Returns `{ test, expect, agora, sorteio, uuid, sql }`. */
function replayFixtures(options) {
  const { test: base, expect } = require('@playwright/test');
  const o = { ...DEFAULTS, ...options };
  const record = Boolean(o.record ?? process.env.ANYE2E_RECORD === '1');
  if (record) assertRecordable(o.baseURL);
  const files = new Map();
  const attached = new WeakSet();
  let seq = 0;

  const recordingPath = (spec) => path.join(o.dir, `${path.relative(o.root, spec).replace(/\.spec\.[cm]?[jt]s$/, '')}.json`);

  /** The state of a spec in this worker, one per repetition: a new recording when recording, else the file's. */
  function stateOf(spec) {
    const key = `${spec}#${base.info().repeatEachIndex}`;
    if (files.has(key)) return files.get(key);
    const file = recordingPath(spec);
    let recording;
    if (record) recording = { at: new Date().toISOString(), contexts: [], owners: [], sql: [] };
    else if (fs.existsSync(file)) recording = JSON.parse(fs.readFileSync(file, 'utf8'));
    else throw new Error(`${path.relative(o.root, file)} does not exist: record it first`);
    const state = { spec, recording, contexts: 0, opened: new Map(), used: [], sqlUsed: new Set(), cursor: 0, lastWrite: 0, delay: 0, problems: [], reported: 0, seeds: new Map() };
    files.set(key, state);
    return state;
  }

  /** The recording index of the context the current test opens now: the k-th context a test opens is the k-th recorded under its title. */
  function contextIndex(state) {
    const owner = ownerOf(base.info());
    const k = state.opened.get(owner) ?? 0;
    state.opened.set(owner, k + 1);
    if (record) {
      state.recording.owners.push(owner);
      return state.contexts++;
    }
    let seen = -1;
    const index = state.recording.owners.findIndex((w) => w.replaceAll('\\', '/') === owner && ++seen === k);
    return index === -1 ? state.recording.owners.length + state.contexts++ : index;
  }

  const hooks = { isWrite: o.isWrite, sqlWrites: o.sqlWrites };

  /** Saves the server's answer to one request as scrubbed entries, through `split`. */
  function remember(entries, method, url, post, response, raw, d) {
    const type = response.headers()['content-type'] ?? 'application/json';
    const textual = /json|text|javascript|xml|markdown|csv/.test(type);
    const text = textual ? raw.toString('utf8') : raw.toString('base64');
    const keep = o.keep();
    for (const e of o.split(method, url, post, text, { s: response.status(), t: type, ...(textual ? {} : { e: 'base64' }) })) {
      entries.push({ ...e, q: ++seq, d, i: e.i == null ? e.i : scrub(e.i, keep), b: e.e ? e.b : scrub(e.b, keep) });
    }
  }

  /** Answers a request from the recording of context `n`, with the longest recorded delay among the entries taken. */
  function replay(state, n, method, url, post) {
    state.delay = 0;
    const entries = state.recording.contexts[n] ?? [];
    const used = (state.used[n] ??= new Set());
    const keep = o.keep();
    const pick = (k, i) => {
      const hit = take(state, entries, used, k, i == null ? i : scrub(i, keep), hooks);
      if (hit) o.check(hit, state.problems);
      return hit;
    };
    const fallback = () => {
      const hit = pick(`${method} ${url.pathname}${url.search}`, post);
      if (!hit) {
        state.problems.push(`no recording for ${method} ${url.pathname}${url.search}: record it again`);
        return { status: 404, contentType: 'application/json', body: '{"error":{"code":"not_recorded"}}' };
      }
      return { status: hit.s, contentType: hit.t ?? 'application/json', body: hit.e ? Buffer.from(hit.b, 'base64') : hit.b };
    };
    const reply = o.answer(method, url, entries) ?? o.join(method, url, post, pick, state.problems) ?? fallback();
    return { ...reply, delay: state.delay };
  }

  /** Makes a context record or replay its API requests. */
  async function attach(context, spec) {
    if (attached.has(context)) return;
    attached.add(context);
    const state = stateOf(spec);
    const n = contextIndex(state);
    const entries = record ? (state.recording.contexts[n] = []) : (state.recording.contexts[n] ?? []);
    if (!record) await context.clock.install({ time: agora() });
    await context.route((url) => o.isApi(url), async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const post = request.postData() ?? undefined;
      if (!record) {
        const r = replay(state, n, request.method(), url, post);
        if (r.delay) await new Promise((done) => setTimeout(done, r.delay));
        return route.fulfill({ status: r.status, contentType: r.contentType, body: r.body });
      }
      const started = Date.now();
      let response;
      let raw;
      try {
        response = await route.fetch();
        raw = await response.body();
      } catch {
        return route.abort().catch(() => undefined);
      }
      remember(entries, request.method(), url, post, response, raw, Date.now() - started);
      return route.fulfill({ response, body: raw }).catch(() => undefined);
    });
    patchRequest(context.request, state, n, entries);
  }

  /** Makes an APIRequestContext record or replay its calls, keyed with the `api:` prefix on the method. */
  function patchRequest(request, state, n, entries) {
    for (const method of ['get', 'post', 'fetch']) {
      const original = request[method].bind(request);
      request[method] = async (target, opts = {}) => {
        const verb = (method === 'fetch' ? opts.method ?? 'GET' : method).toUpperCase();
        const url = new URL(target, o.baseURL);
        const post = opts.data === undefined ? undefined : canonical(opts.data);
        if (record) {
          const started = Date.now();
          const response = await original(target, opts);
          const raw = await response.body();
          remember(entries, `api:${verb}`, url, post, response, raw, Date.now() - started);
          return response;
        }
        const r = replay(state, n, `api:${verb}`, url, post);
        return fakeResponse(url.href, r.status, r.body, r.contentType);
      };
    }
  }

  /** The time of the recording, moving with the clock: the same `now` on recording and replay. */
  function agora() {
    const state = stateOf(base.info().file);
    if (state.offset === undefined) {
      if (record) state.recording.at = new Date().toISOString();
      state.offset = Date.parse(state.recording.at) - Date.now();
    }
    return new Date(Date.now() + state.offset);
  }

  /** A number in [0, 1), like Math.random, in the same sequence on recording and replay: each test or hook has its own, seeded by its title. */
  function sorteio() {
    const info = base.info();
    const state = stateOf(info.file);
    const owner = ownerOf(info);
    const seed = ((state.seeds.get(owner) ?? [...owner].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7)) + 0x6d2b79f5) | 0;
    state.seeds.set(owner, seed);
    let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** A version 4 UUID drawn from `sorteio`, the same on recording and replay. */
  function uuid() {
    const hex = Array.from({ length: 32 }, () => Math.floor(sorteio() * 16).toString(16));
    hex[12] = '4';
    hex[16] = ((parseInt(hex[16], 16) & 3) | 8).toString(16);
    const h = hex.join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }

  /** Runs a SQL statement through the `sql` hook when recording and saves its result; on replay answers from the recording and moves the last write past a recorded write. */
  async function sql(text) {
    const state = stateOf(base.info().file);
    if (record) {
      const result = await o.sql(text);
      state.recording.sql.push({ q: text, n: ++seq, rows: result.rows, rowCount: result.rowCount });
      return result;
    }
    const all = state.recording.sql;
    const hit = all.find((e) => !state.sqlUsed.has(e) && e.q === text) ?? all.filter((e) => e.q === text).at(-1);
    if (!hit) {
      state.problems.push(`no recording for the query ${text.slice(0, 200)}: record it again`);
      return { rows: [], rowCount: 0 };
    }
    state.sqlUsed.add(hit);
    if (hit.n !== undefined && o.sqlWrites(hit)) state.lastWrite = Math.max(state.lastWrite, hit.n);
    return { rows: hit.rows, rowCount: hit.rowCount };
  }

  const test = base.extend({
    ...hermeticFixtures(),
    recorder: [async ({ browser }, use) => {
      const original = browser.newContext.bind(browser);
      browser.newContext = async (opts) => {
        const context = await original(opts);
        o.onContext(context, base.info());
        await attach(context, base.info().file);
        return context;
      };
      await use();
      browser.newContext = original;
      if (!record) return;
      for (const state of files.values()) {
        const file = recordingPath(state.spec);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, `${JSON.stringify(state.recording, null, 1)}\n`);
      }
    }, { scope: 'worker', auto: true }],
    request: async ({ request }, use, info) => {
      const state = stateOf(info.file);
      const n = contextIndex(state);
      const entries = record ? (state.recording.contexts[n] = []) : (state.recording.contexts[n] ?? []);
      patchRequest(request, state, n, entries);
      await use(request);
    },
    context: async ({ context }, use, info) => {
      o.onContext(context, info);
      await attach(context, info.file);
      await use(context);
    },
    recordedProblems: [async ({}, use, info) => {
      await use();
      const state = files.get(`${info.file}#${info.repeatEachIndex}`);
      if (!state) return;
      const fresh = state.problems.slice(state.reported);
      state.reported = state.problems.length;
      expect(fresh, 'the replay of the recording failed').toEqual([]);
    }, { auto: true }],
  });

  return { test, expect, agora, sorteio, uuid, sql };
}

module.exports = { replayFixtures, fakeResponse };
