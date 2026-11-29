const { test } = require('anye2e');

for (let i = 0; i < 12; i++) {
  test(`late request ${i}`, async ({ visit, page }) => {
    await visit('benefits.index');
    await page.evaluate((ms) => { fetch(`/slow?ms=${ms}`); }, 20 + i * 15);
    await page.waitForTimeout(10 + i * 12);
  });
}
