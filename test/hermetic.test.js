'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { trackContexts, closeLeftovers } = require('../packages/core/src/hermetic');
const { installCommand } = require('../packages/core/src/linux');

/** A browser double whose `newContext` returns closable context doubles. */
function fakeBrowser() {
  return {
    async newContext() {
      const c = new EventEmitter();
      c.closed = false;
      c.close = async () => { c.closed = true; c.emit('close'); };
      return c;
    },
  };
}

test('closes the contexts a test leaves open and annotates them; keeps the ones opened before', async () => {
  const browser = fakeBrowser();
  trackContexts(browser);
  trackContexts(browser);
  const shared = await browser.newContext();
  const info = { annotations: [] };
  let leaked;
  let closedInTest;
  await closeLeftovers({}, async () => {
    leaked = await browser.newContext();
    closedInTest = await browser.newContext();
    await closedInTest.close();
  }, info);
  assert.deepStrictEqual([leaked.closed, shared.closed], [true, false]);
  assert.deepStrictEqual(info.annotations, [{ type: 'anye2e-polluter', description: '1' }]);
});

test('a test that closes what it opens gets no annotation', async () => {
  const browser = fakeBrowser();
  trackContexts(browser);
  const info = { annotations: [] };
  await closeLeftovers({}, async () => { await (await browser.newContext()).close(); }, info);
  assert.deepStrictEqual(info.annotations, []);
});

test('installCommand follows the lockfile', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anye2e-linux-'));
  assert.strictEqual(installCommand(dir), 'npm ci');
  fs.writeFileSync(path.join(dir, 'pnpm-lock.yaml'), '');
  assert.match(installCommand(dir), /pnpm install --frozen-lockfile/);
});
