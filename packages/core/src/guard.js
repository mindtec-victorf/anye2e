'use strict';
const { GuardError } = require('./errors');

/** Tells whether a hostname matches an allowlist entry, where "*.x" matches subdomains of x only. */
function hostMatches(host, entry) {
  if (entry.startsWith('*.')) return host.endsWith(entry.slice(1)) && host.length > entry.length - 1;
  return host === entry;
}

/** Throws unless the base URL points to a host on the allowlist. */
function assertHostAllowed(baseURL, hosts) {
  const host = new URL(baseURL).hostname.toLowerCase();
  if (!hosts.some((h) => hostMatches(host, h.toLowerCase()))) {
    throw new GuardError(`host ${host} is not in the allowlist (${hosts.join(', ')}); add it to "hosts" in anye2e.config.mjs to test it`);
  }
}

const DISPOSABLE = ['localhost', '127.0.0.1', '[::1]', '*.test', '*.localhost'];

/** Throws unless the base URL points to a throwaway system (localhost, 127.0.0.1, [::1], *.test or *.localhost), the only kind a recording may be made against; the project allowlist cannot widen it. */
function assertRecordable(baseURL) {
  const host = new URL(baseURL).hostname.toLowerCase();
  if (!DISPOSABLE.some((h) => hostMatches(host, h))) throw new GuardError(`recording runs only against a throwaway system (${DISPOSABLE.join(', ')}), not ${host}`);
}

module.exports = { assertHostAllowed, assertRecordable, hostMatches, GuardError };
