'use strict';
const { replayFixtures } = require('../../../packages/core/src/replay');

const { test, expect, uuid } = replayFixtures({
  record: process.env.REPLAY_RECORD === '1',
  baseURL: process.env.REPLAY_BASE,
  dir: process.env.REPLAY_DIR,
  root: __dirname,
  isApi: (url) => url.pathname === '/benefits' || url.pathname === '/echo-headers',
});

test('the page and the API answer the same with or without the server', async ({ page, request }) => {
  await page.goto('/benefits');
  await expect(page.locator('body')).toContainText(/benefit/i);
  const r = await request.get('/echo-headers', { headers: { authorization: 'Bearer abc.def', 'x-mail': 'ana@cliente.com.br' } });
  expect(r.status()).toBe(200);
  const body = await r.json();
  const live = process.env.REPLAY_RECORD === '1';
  expect(body.authorization).toMatch(live ? /^Bearer abc\.def$/ : /^Bearer token-[0-9a-f]{8}$/);
  expect(body['x-mail']).toMatch(live ? /^ana@cliente\.com\.br$/ : /^u[0-9a-f]{8}@example\.test$/);
  expect(uuid()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4/);
});
