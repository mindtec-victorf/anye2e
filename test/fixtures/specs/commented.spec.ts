import { test } from 'anye2e';

test('lists reports', async ({ visit }) => {
  /* await visit('reports.legacy'); */
  await visit('reports.index');
});
