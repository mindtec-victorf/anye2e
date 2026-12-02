const { test, expect } = require('anye2e');

test.use({ profile: 'admin' });

test('runs logged in as the profile', async ({ visit, page }) => {
  await visit('benefits.index');
  await expect(page.locator('#who')).toHaveText(/^(user|sso)-/);
});

test('data.create runs as the profile', async ({ data }) => {
  const rec = await data.create('Benefit', { name: 'x' });
  expect(rec.by).toMatch(new RegExp(process.env.EXPECT_BY || '^(user|sso)-'));
});
