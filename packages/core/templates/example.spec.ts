import { test, expect } from 'anye2e';

test('home page opens @EXAMPLE-R1', async ({ page, step }) => {
  await page.goto('/');
  await step.capture('home');
  await expect(page).toHaveTitle(/.+/);
});
