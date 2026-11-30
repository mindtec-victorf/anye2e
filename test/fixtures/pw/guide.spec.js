const { test, expect } = require('anye2e');

test('creates a benefit through the form', async ({ visit, page, step, stamp }) => {
  const name = stamp();
  await visit('benefits.create');
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Category').selectOption('Food');
  await page.getByLabel('Password').fill('hunter2-secret');
  await step.capture('form filled');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('h1')).toHaveText('Benefits');
  await step.capture('list after');
});
