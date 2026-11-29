import { test, expect } from 'anye2e';

test.describe('benefits @4146932-R2', () => {
  test('creates a benefit @4146932-R1', async ({ visit }) => {
    await visit('benefits.index');
    await visit("benefits.edit", { id: 1 });
    const label = "visit('not.a.route')";
    expect(label).toBeTruthy();
  });
});
