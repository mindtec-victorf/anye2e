---
name: e2e
description: Use when a web change needs end-to-end coverage or QA — writing, running or maintaining a versioned E2E suite, checking what a diff affects, proving the full suite before merging into master, or reviewing request performance. Works on any web stack through AnyE2E (Playwright underneath, official Laravel adapter); the CLI does the work and this skill tells you when and how to use it.
---

# AnyE2E — versioned end-to-end suites

AnyE2E keeps the E2E suite in the application repository. The CLI selects what a change
affects, runs it with Playwright, and writes results, performance and requirement coverage
to `.anye2e/`. You write and maintain specs; you never reimplement what the CLI does.

## Setup

```bash
npm i -D github:mindtec-victorf/anye2e#semver:^1.1 @playwright/test
npx playwright install chromium
npx anye2e init            # config, example spec, requirements, .gitignore
npx anye2e map             # first impact map (doctor warns until it exists)
npx anye2e doctor          # environment checks
```

Then `npx anye2e preflight`. It never assumes what is installed: it lists what is missing
(for Laravel, the `anye2e/laravel` adapter; for other stacks, an adapter) with the install
command. Ask the user whether to install it. If they say not now, run
`npx anye2e preflight --dismiss <id>`: the warning stays quiet for 8 hours and AnyE2E keeps
working without it (Laravel routes come from `php artisan route:list --json`, data is created
through the screen, login goes through AnySSO or the screen).

What goes into git: `anye2e.config.mjs`, `e2e/specs/`, `e2e/requirements.yaml`,
`anye2e.map.json`. Everything a run produces stays in `.anye2e/`.

## QA session on a change

1. **Agree on done.** Ask what changed, which screens and profiles matter, what worries the
   requester and what is out of scope. Record the answer as requirements in
   `e2e/requirements.yaml` with ids `<ref>-<rule>` (ref = issue or ticket; without one, a
   feature slug).
2. **See what exists.** `npx anye2e impact` lists the specs the current diff affects and why.
3. **Explore the screen** before writing selectors (see "Exploring").
4. **Write or adjust specs** following [writing specs](references/writing-specs.md): golden
   persistence path first, tags `@<ref>-<rule>` in titles, `step.capture()` before and after
   each persistence step.
5. **Run.** `npx anye2e run --mode medium` for a visual QA report, `--mode basic` for a quick
   check, `--mode full` for video, HAR and full traces. On failure read the trace and fix the
   spec or report the bug; never change an assertion to make it pass.
6. **Refresh the map.** `npx anye2e map`, review the `curated` part, and commit map and specs
   together.
7. **Deliver** `.anye2e/runs/<id>/index.html` and `results.json`; a consumer may render its own
   branded report from `results.json`.

Details, including the black-box variant for remote environments, in
[QA session](references/qa-session.md).

A throwaway check ("does this screen open?") uses the browser directly, with no spec and no
report. Ask whether it should become a permanent test; without a yes, nothing goes into git.

## Test guide of a delivery

A `medium` or `full` run also records each step by the element's accessible name (click, typing,
choice; password, one-time-code and card fields as `env:ANYE2E_SECRET`), and `step.capture()`
blurs e-mails, document numbers, phones, cards, names in name columns and the signed-in user,
keeping the values the test typed.

```bash
npx anye2e run --mode medium --all
npx anye2e export guide --title "<what is being tested>" [--voice voice.json] [--theme <dir>] [--json]
```

It writes `.anye2e/runs/<id>/guide/`: `guide.html` (one file, screenshots embedded), `guide.pdf`
and `steps/<scenario>.json` in `anyguide.steps/1`. Only passed tests become scenarios; each lists
its steps in order with the captures where they were taken, and the titles of its tagged
requirements as the expected result. Write test titles and requirement titles for the person who
will follow them. `--voice` changes the sentences and labels (same format as an AnyGuide voice);
`--theme` reads `theme.css` and `logo.svg|png`. `--json` prints one `anye2e.guide/1` line.

`npx anye2e export flow` turns the same run into AnyFlow flows: each capture becomes a screen and
the steps between two captures the arrow. It writes `.anye2e/runs/<id>/flow/<scenario>/` with one
page per capture and `build.sh`; run it with `AF` set to the AnyFlow CLI to build
`flows/<scenario>`, then open it on the AnyFeedback canvas.

The other way round, an approved flow becomes a spec draft:
`npx anye2e draft spec --flow flows/<name> --url <start path> --out e2e/specs/<name>.spec.js`. It
follows the first arrow out of each screen, clicks each arrow's selector and captures each screen;
an arrow without a selector throws until you write that step. Add the assertions and the stamp.

## Exploring

Use `agent-browser` to read the screen cheaply before writing a spec:

```bash
agent-browser --engine lightpanda open http://localhost:8000/benefits
agent-browser snapshot -i          # accessibility tree with @refs
agent-browser open http://localhost:8000/benefits && agent-browser screenshot shot.png
```

Lightpanda gives the accessibility tree without rendering; use the default Chrome engine when
you need to see the screen. Sessions from AnySSO load with `--state <files.state>`.

Without agent-browser, Playwright's own command line reads the same accessibility tree:
`npx @playwright/cli open <url>`, then `npx @playwright/cli snapshot`.

## Watching and controlling a run

`run` checks that the application answers before starting the browser; start it first, in the
same shell call when your tool runner does not keep background processes alive.

Every run logs each step to `.anye2e/runs/<id>/events.ndjson` (`run`, `plan`, `playwright`,
`suite`, `test_begin`, `test_end`, `post`, `done`). Long runs go to the background; read their
state instead of waiting blind:

```bash
npx anye2e run --all --json        # last stdout line: anye2e.run/1 result (ok, counts, paths)
npx anye2e status                  # stage, done/total, running tests, failures so far
npx anye2e status --json           # the same as anye2e.state/1
npx anye2e stop                    # ends the latest run; its state becomes "stopped"
```

`--events` streams the event lines to stdout while the run happens. A failure listed by
`status` can be investigated before the run ends.

## Flaky tests

A test that passes only sometimes hides a real failure. Most come from a fixed wait: write the
test to wait for a state (a response finished, a row with the stamp visible, a button enabled),
never for a number of milliseconds.

```bash
npx anye2e run --repeat 3      # each test 3 times; tests with mixed outcomes are listed as flaky
npx anye2e run --cpu 6         # Chromium 6 times slower: shows what passes only on a fast machine
```

`results.json` keeps every outcome of a repeated test in `attempts` and sets `flaky`; the report
marks it. A flaky test is a finding: fix the wait or report the bug, never add a retry to hide it.
Projects with their own Playwright fixtures call `throttleCpu(context)` from `anye2e` once per
context for `--cpu` to reach their pages.

## Record and replay

A suite that needs a heavy system (database, queues, containers) can record it once and replay it
on every run: `const { test, expect, agora, sorteio, uuid, sql } = replayFixtures({ record, baseURL,
dir, root, isApi })` from `anye2e/replay`. Recording runs only against a throwaway host (localhost,
`*.test`, `*.localhost`) and saves each answer with tokens, e-mails, CPF, CNPJ and phones replaced
by fixed placeholders; review the recording before committing it anyway. Use `agora()`, `sorteio()`
and `uuid()` instead of `Date.now()`, `Math.random()` and random ids, and `sql()` for direct
queries, so recording and replay see the same values. Record again when the API changes.

## Running before master

The full suite proves a commit. Run it on a clean tree:

```bash
npx anye2e run --all       # publishes the anye2e/full status on HEAD when the tree is clean
npx anye2e verify          # exit 0 only when HEAD carries a passing anye2e/full status
```

A new commit needs a new proof. Other events (`pr`, `push`, `manual`) run only the affected
specs, as configured in `events` of `anye2e.config.mjs`.

In a pull request, compare against its target branch: `npx anye2e run --base origin/<target>`
runs the specs the pull request affects, and the arguments after `--` go to Playwright Test
(`-- --project=screens`).

## Impact map

`anye2e.map.json` maps each spec to the files it reaches. `generated` comes from the code
(route of each `visit()` → handler → imports) and is rewritten by `npx anye2e map`. `curated`
is yours: add the dependencies the code cannot show (autoloaded classes, events, jobs,
dynamic calls) when you write or review a spec. `npx anye2e map --check` fails on a stale
map. Visit screens by route name (`visit('benefits.index')`) so the map can follow them.

## Data rules

- Each spec finds its own data by its own stamp: `const name = stamp()`, then search, filter
  and assert on that value only.
- Never count rows, assume an empty list or use "the first row".
- Nothing is cleaned up. `data.create()` and `track()` feed the run ledger, which reports volume.
- `data: 'ui'` environments (remote ones) create records through the screen.

## Performance

Every run records each request (TTFB, duration, size, Server-Timing) and Web Vitals per page.
Budgets in `perf.budgets` warn, or fail with `perf.failOnBudget`. The query count per request
is the most reliable signal across machines. A regression against the local baseline keeps
the old baseline until `npx anye2e perf accept`.

## Stack without an adapter

When `npx anye2e preflight` reports the `adapter` check for a stack with no official adapter:

1. Tell the user the stack has no official adapter yet and that you will build one in
   `e2e/adapter/`, active only in local and testing environments.
2. Implement it from [building an adapter](references/building-an-adapter.md).
3. Run `npx anye2e doctor --adapter` until every check passes; only then use it.
4. Offer to contribute it to github.com/mindtec-victorf/anye2e. Open an issue or pull request
   only after an explicit yes.

## Safety

- The host allowlist in `hosts` is enforced before any browser starts; never add production.
- Test routes exist only where the adapter allows them; `doctor --adapter` proves it.
- Proof is real or absent: no mocked screens, no reused screenshots, no forged sessions.
- AnySSO configuration and sessions stay outside the repository; AnyE2E uses them in place.
- Against real data (a client copy or homolog), set `blur` in the config for what the built-in
  rules miss (account numbers, balances, addresses). Traces and `full` mode output keep
  everything unblurred: they never leave the machine (no ticket, CI artifact or message).
