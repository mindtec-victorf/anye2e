# Writing specs

Specs are Playwright Test files in `e2e/specs/` that import `test` and `expect` from `anye2e`.

## Fixtures

| Fixture | Use |
|---|---|
| `visit(name, params?)` | Navigate by route name; the impact map follows it. |
| `stamp()` | Unique value `E2E_<date>_<time>_<ms>_w<worker>n<counter><hex>` to mark the data a test creates. |
| `data.create(model, attributes?)` | Create a record through the adapter; refused when `data` is `ui`. |
| `track(model, id)` | Record a row created through the screen in the run ledger. |
| `step.capture(label)` | Full-page screenshot in `medium` and `full` modes. |
| `test.use({ profile })` | Run as a configured profile. |

## Selectors and waits

- Prefer role, label and test id: `getByRole('button', { name: 'Save' })`, `getByLabel('Name')`.
- Never select by position (`nth-child`, "first row").
- Wait for a condition (`expect(locator).toBeVisible()`, a response), never a fixed sleep.
- Raw technical errors shown to the user (stack traces, SQL) are failures.

## Golden persistence path

Listing → Create → Listing (new item appears) → Edit → Listing (change reflected), with
`step.capture()` before and after each step. The pair of captures is the proof.

```ts
import { test, expect } from 'anye2e';

test('creates and edits a benefit @T-123-R1 @T-123-R2', async ({ visit, page, stamp, step, track }) => {
  const name = stamp();
  await visit('benefits.index');
  await step.capture('list before');
  await page.getByRole('link', { name: 'New benefit' }).click();
  await page.getByLabel('Name').fill(name);
  const saved = page.waitForResponse((r) => r.url().includes('/benefits') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Save' }).click();
  track('Benefit', (await (await saved).json()).id);
  await visit('benefits.index');
  await page.getByPlaceholder('Search').fill(name);
  await expect(page.getByRole('row', { name })).toBeVisible();
  await step.capture('list after');
});
```

## Order of cases

1. Persistence golden path. 2. Validations. 3. Forms and modals. 4. Uploads. 5. Profiles.
6. Navigation. 7. Layout. 8. Edge cases. 9. Regression of adjacent screens.
