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
| `test.use({ profile })` | Run as a configured profile; call it at file or `test.describe` level, never inside a test. Without it, the first profile in the config is used. |

## Getting the id of a record created through the screen

`track(model, id)` needs the id the application gave the record. Read it from what the screen
already exposes, in this order: the URL after saving (`/benefits/12` or `?id=12`), a link or
`data-id` on the new row (`getByRole('row', { name }).getByRole('link', { name: 'Edit' })`'s
`href`), or the JSON response when the form posts with `fetch`. When none exposes it, skip
`track()`: the stamp still identifies the record and the ledger is only a volume report.

## Selectors and waits

- Prefer role, label and test id: `getByRole('button', { name: 'Save' })`, `getByLabel('Name')`.
- Never select by position (`nth-child`, "first row").
- Wait for a condition (`expect(locator).toBeVisible()`, a response), never a fixed sleep.
- Raw technical errors shown to the user (stack traces, SQL) are failures.

## Hermetic tests

- **No async wait:** wait for a state, never a duration. A debounced write (autosave): wait for "saved" after each edit, or the number of requests depends on machine speed and replay serves the wrong state.
- **No polluter:** close every context, page and record the test opens; prefer the `page`/`context` fixtures.
- **No brittle:** each test passes alone. Shared state only in `beforeAll`, released in `afterAll`.
- **No victim:** each test passes in any order, in the full suite.
- **Hermetic:** passes on the gate's OS and resources (`run --linux`).
- **Budget:** a test over half its timeout is a finding; suite growth needs a reason.
- **Flaky:** quarantine with a deadline and fix; never a retry.
- **Hover:** after navigating, park the mouse off hover-triggered UI; Linux starts the cursor at (0, 0).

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
  await page.getByRole('button', { name: 'Save' }).click();
  await visit('benefits.index');
  await page.getByPlaceholder('Search').fill(name);
  const row = page.getByRole('row', { name });
  await expect(row).toBeVisible();
  const href = await row.getByRole('link', { name: 'Edit' }).getAttribute('href');
  track('Benefit', href.match(/\/(\d+)\//)[1]);
  await step.capture('list after');
});
```

## Projects with their own Playwright config

A single-page app without server routes, or one seeded by its own CLI, sets `playwrightConfig` in
`anye2e.config.mjs` and keeps the setup in its own files: `webServer` or a fixture that starts the
app on a free port with throwaway data, `projects` for viewports and color schemes, and the
project's own fixtures (failing on console errors, waiting for the screen to settle). `visit()`,
`data` and profiles do not apply; set `impact.global` to the source folders, since the impact map
cannot follow routes. Wait for server state with `expect.poll`, never a sleep.

## Order of cases

1. Persistence golden path. 2. Validations: each required field empty while the others are
valid, so one rule fails at a time. 3. Forms and modals. 4. Uploads. 5. Profiles: hidden
buttons and the forbidden action sent directly (`page.request.post(...)`) as the weaker profile.
6. Navigation. 7. Layout. 8. Edge cases. 9. Regression of adjacent screens.
