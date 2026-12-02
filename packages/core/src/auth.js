'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { request } = require('@playwright/test');
const { AuthError } = require('./errors');
const { commandFor } = require('./command');

const ANYSSO_SCHEMA = 'anysso.login/1';

/** Logs a profile in through the adapter login route and saves its storage state under the output directory. */
async function appSession(config, name, profile, outDir) {
  const ctx = await request.newContext({ baseURL: config.baseURL, ignoreHTTPSErrors: config.insecure === true });
  try {
    const res = await ctx.post('/_anye2e/login', { data: { user: profile.user, attributes: profile.attributes || {} }, headers: { 'X-AnyE2E-Token': process.env.ANYE2E_TOKEN || '' } });
    if (res.status() === 404) throw new AuthError(`login route /_anye2e/login does not exist at ${config.baseURL}; install the adapter (see "npx anye2e preflight"), set auth.provider to 'anysso', or log in through the screen in the spec and leave profiles empty`);
    if (!res.ok()) throw new AuthError(`login for profile "${name}" failed with HTTP ${res.status()} at /_anye2e/login; check ANYE2E_TOKEN and the adapter`);
    const file = path.join(outDir, 'state', `${name}.json`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    await ctx.storageState({ path: file });
    return { storageState: file, initScript: null, authorization: null };
  } finally {
    await ctx.dispose();
  }
}

/** Runs a command and resolves with its exit code and standard output. */
function capture(cmd, args) {
  return new Promise((resolve, reject) => {
    const [file, argv, opts] = commandFor(cmd, args);
    const child = spawn(file, argv, { stdio: ['ignore', 'pipe', 'inherit'], ...opts });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.on('error', (e) => reject(new AuthError(`could not start "${cmd}": ${e.message}; install AnySSO or set auth.anyssoCommand`)));
    child.on('close', (code) => resolve({ code, out }));
  });
}

/** `(config: Config, sub: string, name: string, profile: Profile, extra?: string[]) => Promise<object|null>`: runs `anysso <sub> <baseURL> ...extra --user <profile.user or name> --json` (plus `--config` when set) and returns its last output line parsed as JSON, or null when that line is not JSON. */
async function anysso(config, sub, name, profile, extra = []) {
  const args = [sub, config.baseURL, ...extra, '--user', profile.user || name, '--json'];
  const configPath = config.auth.anyssoConfig || process.env.ANYSSO_CONFIG;
  if (configPath) args.push('--config', configPath);
  const { out } = await capture(config.auth.anyssoCommand || 'anysso', args);
  const last = out.trim().split('\n').filter(Boolean).pop() || '';
  try { return JSON.parse(last); } catch (_) { return null; }
}

/** `(config: Config, name: string, profile: Profile) => Promise<{ storageState: string, initScript: string|null, authorization: string|null }>`: logs a profile in through AnySSO and returns its session files, used in place; a storage session also gets its init script and `Bearer <token>` from `anysso export --format token`. Throws AuthError when AnySSO fails or answers another schema. */
async function anyssoSession(config, name, profile) {
  const result = await anysso(config, 'login', name, profile);
  if (!result) throw new AuthError(`AnySSO did not end with a JSON line for profile "${name}"`);
  if (result.schema !== ANYSSO_SCHEMA) throw new AuthError(`AnySSO answered schema ${result.schema}; AnyE2E expects ${ANYSSO_SCHEMA}`);
  if (!result.ok) throw new AuthError(`AnySSO login failed for profile "${name}": ${result.message || result.reason}`, { reason: result.reason, hints: result.hints || [] });
  if (result.kind !== 'storage') return { storageState: result.files.state, initScript: null, authorization: null };
  const token = await anysso(config, 'export', name, profile, ['--format', 'token']);
  return { storageState: result.files.state, initScript: result.files.initScript, authorization: token && token.ok && token.value ? `Bearer ${token.value}` : null };
}

/** Prepares a session for every configured profile and records their file paths in sessions.json. */
async function prepareSessions(config, { outDir }) {
  fs.mkdirSync(outDir, { recursive: true });
  const entries = Object.entries(config.profiles || {});
  const make = config.auth.provider === 'anysso' ? (n, p) => anyssoSession(config, n, p) : (n, p) => appSession(config, n, p, outDir);
  const sessions = Object.fromEntries(await Promise.all(entries.map(async ([n, p]) => [n, await make(n, p)])));
  fs.writeFileSync(path.join(outDir, 'sessions.json'), JSON.stringify(sessions, null, 2));
  return sessions;
}

/** Playwright global setup that prepares the profile sessions of the current run. */
async function globalSetup() {
  const { runtimeContext } = require('./context');
  const { loadConfig } = require('./config');
  const ctx = runtimeContext();
  const config = await loadConfig(ctx.cwd, { env: ctx.env || undefined });
  await prepareSessions(config, { outDir: path.dirname(ctx.sessionsFile) });
}

module.exports = globalSetup;
module.exports.prepareSessions = prepareSessions;
