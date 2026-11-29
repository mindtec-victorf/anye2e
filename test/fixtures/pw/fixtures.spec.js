const { test, expect } = require('anye2e');

test('visit resolves named route with params', async ({ visit, page }) => {
  await visit('benefits.edit', { id: 7 });
  await expect(page.locator('h1')).toHaveText('Edit 7');
});

test('stamp format and uniqueness', async ({ stamp }) => {
  const values = Array.from({ length: 100 }, () => stamp());
  for (const v of values) expect(v).toMatch(/^E2E_\d{8}_\d{6}_\d{3}_w\d+n\d+[0-9a-f]{2}$/);
  expect(values[1] > values[0] || values[1].slice(0, 23) === values[0].slice(0, 23)).toBe(true);
  expect(new Set(values).size).toBe(100);
});

test('data.create posts token and tracks id', async ({ data, visit, page, stamp }) => {
  const name = stamp();
  const rec = await data.create('Benefit', { name });
  expect(rec.id).toBeGreaterThan(0);
  await visit('benefits.index');
  await expect(page.getByText(name)).toBeVisible();
});

test('capture attaches in the current mode', async ({ visit, step }) => {
  await visit('benefits.index');
  await step.capture('list before');
});

test('perf records requests', async ({ visit }) => {
  await visit('benefits.index');
});

test('unknown route name fails clearly', async ({ visit }) => {
  await expect(visit('ghost.index')).rejects.toThrow(/unknown route "ghost.index"/);
});
