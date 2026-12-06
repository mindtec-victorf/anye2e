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

test('recording accepts only a throwaway host, whatever the allowlist says', () => {
  const { assertRecordable } = require('../packages/core/src/guard');
  for (const ok of ['http://localhost:8000', 'http://127.0.0.1:5173/if', 'http://[::1]:3000', 'https://app.test', 'http://cerne.localhost']) assert.doesNotThrow(() => assertRecordable(ok), ok);
  for (const bad of ['https://homolog-x.sicoobes.coop.br', 'https://staging.example.com', 'http://test.example.com']) assert.throws(() => assertRecordable(bad), /throwaway system/, bad);
});
