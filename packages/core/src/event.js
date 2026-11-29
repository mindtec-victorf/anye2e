'use strict';
const fs = require('fs');
const { ConfigError } = require('./errors');

const NAMES = ['pr', 'push', 'manual'];

/** Picks the default branch reference for manual runs, preferring origin/master over origin/main. */
function defaultBranch(refExists) {
  if (!refExists || refExists('origin/master')) return 'origin/master';
  return refExists('origin/main') ? 'origin/main' : 'origin/master';
}

/** Reads the pre-push SHA of a GitHub push event, or null when the push created the branch. */
function pushedFrom(env) {
  if (!env.GITHUB_EVENT_PATH || !fs.existsSync(env.GITHUB_EVENT_PATH)) return null;
  const before = JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, 'utf8')).before;
  return before && !/^0+$/.test(before) ? before : null;
}

/** Resolves the event of this run from an explicit flag or the CI environment, with the base to diff against. */
function resolveEvent({ flag, base, env = process.env, refExists } = {}) {
  let name;
  let target = null;
  if (flag) {
    [name, target = null] = flag.split(':');
    if (!NAMES.includes(name)) throw new ConfigError(`event must be one of ${NAMES.join(', ')} or pr:<branch> (got ${flag})`);
  } else if (env.GITHUB_EVENT_NAME === 'pull_request' || env.GITHUB_EVENT_NAME === 'pull_request_target') {
    name = 'pr';
    target = env.GITHUB_BASE_REF || null;
  } else if (env.GITHUB_EVENT_NAME === 'push') {
    name = 'push';
    target = env.GITHUB_REF_NAME || null;
  } else {
    name = 'manual';
  }
  const fallback = name === 'pr' && target ? `origin/${target}` : name === 'push' ? pushedFrom(env) || '@{upstream}' : defaultBranch(refExists);
  return { name, target, base: base || fallback };
}

/** Returns the selection policy configured for an event, checking "<event>:<target>" before "<event>". */
function policyFor(config, event) {
  const events = config.events || {};
  return (event.target && events[`${event.name}:${event.target}`]) || events[event.name] || 'all';
}

module.exports = { resolveEvent, policyFor };
