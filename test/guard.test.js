'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { assertHostAllowed, GuardError } = require('../packages/core/src/guard');

const HOSTS = ['localhost', '127.0.0.1', '*.test'];

test('allows localhost with port', () => {
  assert.doesNotThrow(() => assertHostAllowed('http://localhost:8000', HOSTS));
});

test('allows subdomain through wildcard', () => {
  assert.doesNotThrow(() => assertHostAllowed('http://app.test', HOSTS));
});

test('wildcard does not match the bare suffix', () => {
  assert.throws(() => assertHostAllowed('http://test', HOSTS), GuardError);
});

test('rejects unlisted host', () => {
  assert.throws(() => assertHostAllowed('https://acme.com', HOSTS), (e) => e instanceof GuardError && /acme\.com/.test(e.message));
});
