const { test, expect } = require('anye2e');

test.use({ profile: 'admin' });

test('runs logged in as the profile', async ({ visit, page }) => {
  await visit('benefits.index');
  await expect(page.locator('#who')).toHaveText(/^(user|sso)-/);
});
