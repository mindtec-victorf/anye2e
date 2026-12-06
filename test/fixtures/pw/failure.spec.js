const { test, expect } = require('../../../packages/core/src/fixtures');

test('fails with personal data on screen', async ({ page }) => {
  await page.setContent('<p id="mail">ana@acme.com</p><p id="acct">Conta 12345-6</p>');
  await expect(page.locator('#mail')).toHaveText('nope', { timeout: 300 });
});
