# Changelog

## 1.3.0

- **License:** changed from PolyForm Shield 1.0.0 to AGPL-3.0, with a commercial license available.
- Hermetic suites: the core and `anye2e/replay` fixtures close the browser contexts a test leaves open
  (polluters) and annotate them; `results.json` marks `polluter`, `slow` (over half the timeout) and
  `line` per test, and `run` lists flaky, victims, polluters and slow tests.
- `run --isolation`: reruns each failed test alone (up to 10) and lists those that pass as victims.
- `run --linux`: the same run in the official Playwright Linux image, with `linux.cpus` and
  `linux.memory`, on the working tree as it is.
- `budget.minutes`: caps the run through Playwright's global timeout.
- `anye2e/replay`: the recording key uses `/` on every OS, so a recording made on Windows replays on Linux.
- The e2e skill states the hermetic rules: no async wait, polluter, brittle or victim.

## 1.2.1

- The README and the e2e skill install `#semver:^1.2`.

## 1.2.0

- `recordings stale`: lists the recordings a change made old (the specs that reach a changed file outside
  `recordings.ignore` and have a recording the change does not bring), with those files, and exits 1 when
  there is one. A change that runs every spec names none and says why. `recordings record
  [<spec>...]` records those specs again (by default the stale ones) and replays them once;
  `anye2e/replay` records when `ANYE2E_RECORD=1`.
- `anye2e/replay`: record-and-replay fixtures for Playwright Test. Recording saves each API answer,
  scrubbed of tokens, e-mails, CPF, CNPJ and phones, and runs only against a throwaway host
  (localhost, `*.test`, `*.localhost`); replay answers from the recording in its order, with SQL
  write positions so a read never sees a save the replay has not made. Hooks adapt keys, answers
  and checks to the project's API.
- `draft spec`: writes a spec draft from an AnyFlow flow, one step per arrow and a capture per screen.
- `export flow`: turns the captures of passed tests into AnyFlow flows, one screen per capture and
  the steps between two captures as the arrow, with a `build.sh` of AnyFlow commands.
- `requirement add`: adds a requirement to `e2e/requirements.yaml`, keeping its comments, and lists
  the specs that visit the screen of `--url`, so a comment left on a screen reaches the right spec.
- `preflight` no longer asks for an adapter outside Laravel when `playwrightConfig` is set: the
  project's own config starts and seeds the app.
- `blur`: the project adds CSS selectors, text patterns and table columns to hide in captures and
  failure screenshots, such as account numbers and balances.
- Failure screenshots in `basic` and `medium` modes are taken blurred by AnyE2E instead of by
  Playwright. `full` mode, for investigation, keeps everything unblurred: never share its output.
- `run --repeat n`: runs each test n times; `results.json` keeps every outcome in `attempts`, marks
  `flaky` the tests whose outcomes mix passed and failed, and the run lists them. A repetition that
  failed fails the test; a retry keeps its last outcome.
- `run --cpu n`: slows the CPU of every Chromium page n times through the DevTools Protocol, to show
  the tests that pass only on a fast machine. `throttleCpu(context)` does the same in projects with
  their own fixtures.

- `anye2e/fastify`: a Fastify plugin that serves `POST /_anye2e/factory` from factories the
  application registers.
- `data.create` sends the credentials of the test's profile to the factory: the bearer token of an
  AnySSO single-page app session, otherwise the session cookies.
- `doctor --adapter` checks only the test routes in use (`factory` for `data: 'adapter'`, `login`
  for `auth.provider: 'app'`) and accepts `422` from the factory for the probe model.
- `run` works in projects with `"type": "module"`: the generated Playwright config is a `.cjs` file.
- `run` writes the report even when Playwright stops before running any test.
- `playwrightConfig`: `run` runs the project's own Playwright config (its projects, setup and `use`)
  with the AnyE2E reporter added, instead of the generated one.
- `impact.curated`: a command that prints the curated part of the map for the current code; every
  affected run adds it to the stored map, so files new in a change select their specs. A failing
  command runs every spec.
- `impact.always`: globs of specs that run in every affected run with a change left after
  `impact.ignore`, the few specs that prove the core flows.
- `run` passes the arguments after `--` to Playwright Test unchanged, such as
  `-- --project=web --pass-with-no-tests`.
- `impact.ignore`: globs of changed files that select no spec, such as unit tests and generated files.
- A support file in the specs folder that the impact map lists for some specs selects only those
  specs, not every spec.

- Install from GitHub: `npm i -D github:mindtec-victorf/anye2e#semver:^1.1` and, for the Laravel
  adapter, a Composer `git` repository; `preflight` prints the working Composer command.
- README with logo, badges and a demo of an affected run, built by `docs/media/make/build.js`.

## 1.1.0

- `anye2e export guide`: the test guide of a run as one self-contained HTML file and a PDF, with
  each passed test as a scenario (steps, captures in place, expected result from its
  requirements), plus `anyguide.steps/1` files.
- `medium` and `full` runs record each step by accessible name in `results.json` (`steps`).
- `step.capture()` blurs personal data before the screenshot and keeps what the test typed.

## 1.0.0

- `anye2e run` selects specs per event: the full suite for pull requests into master, the
  affected specs elsewhere, configurable in `anye2e.config.mjs`.
- Versioned impact map `anye2e.map.json`: generated from routes, handlers and imports (PHP,
  JavaScript/TypeScript, Python), plus curated entries; `anye2e map --check` detects a stale map.
- Three modes: `basic`, `medium` (captures) and `full` (video, HAR, traces).
- Fixtures for route-name navigation, unique data stamps, adapter-backed data creation,
  captures, profiles and performance capture.
- Performance per request and per page with budgets and a local baseline (`anye2e perf accept`).
- Requirement matrix from tagged specs and unit JUnit reports, with an optional gate.
- Self-contained HTML report per run.
- `anye2e/full` commit status on clean full runs and `anye2e verify` to require it.
- Network recording and replay for front ends without a live API.
- Profile sessions from the adapter login route or from AnySSO (`anysso.login/1`), optional.
- `anye2e init` and `anye2e doctor`, including adapter conformance checks.
- Laravel adapter `anye2e/laravel` for Laravel 8–13: route table, guarded test data and login
  routes, Server-Timing with query counts, `anye2e:prepare`.
- Claude Code skill `e2e` for QA sessions, spec writing and adapter building.
