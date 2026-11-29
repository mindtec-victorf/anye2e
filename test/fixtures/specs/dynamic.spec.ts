import { test } from 'anye2e';

test('opens every screen', async ({ visit }) => {
  for (const name of ['a.index', 'b.index']) {
    await visit(name);
  }
});
