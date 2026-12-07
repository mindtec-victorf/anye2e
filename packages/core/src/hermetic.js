'use strict';

const open = new Set();
const guarded = new WeakSet();

/** Makes `browser.newContext` count every context it opens in `open` until the context closes. Patches each browser once. */
function trackContexts(browser) {
  if (guarded.has(browser)) return;
  guarded.add(browser);
  const original = browser.newContext.bind(browser);
  browser.newContext = async (options) => {
    const context = await original(options);
    open.add(context);
    context.on('close', () => open.delete(context));
    return context;
  };
}

/** Test fixture body: after the test, closes the contexts it opened through `browser.newContext` and left open, and annotates their count as `anye2e-polluter`. Contexts open before the test, such as those of a `beforeAll`, stay. */
async function closeLeftovers({}, use, testInfo) {
  const before = new Set(open);
  await use();
  const left = [...open].filter((c) => !before.has(c));
  if (left.length) testInfo.annotations.push({ type: 'anye2e-polluter', description: String(left.length) });
  await Promise.all(left.map((c) => c.close().catch(() => undefined)));
}

/** Returns the fixtures that keep a suite free of context polluters, to spread into `test.extend`: `hermeticBrowser` tracks the contexts of the worker's browser, `hermeticTest` closes what each test leaves open. */
function hermeticFixtures() {
  return {
    hermeticBrowser: [async ({ browser }, use) => {
      trackContexts(browser);
      await use();
    }, { scope: 'worker', auto: true }],
    hermeticTest: [closeLeftovers, { auto: true }],
  };
}

module.exports = { hermeticFixtures, trackContexts, closeLeftovers };
