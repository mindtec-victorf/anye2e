# File schemas

## `anye2e.map/1` — `anye2e.map.json` (versioned)

```json
{ "schema": "anye2e.map/1", "inputs": "sha256:…", "generated": { "<spec>": ["<file>"] }, "curated": { "<spec>": ["<file>"] } }
```

`inputs` hashes what determines `generated` (routes used, route names per spec, dependency
edges). Keys and lists are sorted.

## `anye2e.results/1` — `.anye2e/runs/<id>/results.json`

`run` (`id`, `event`, `policy`, `mode`, `sha`, `startedAt`, `finishedAt`), `selection`
(`all`, `specs`, `reasons`, `why`) and `tests[]` (`spec`, `line`, `title`, `tags`, `profile`, `status`,
`durationMs`, `slow` (over half the timeout), `polluter` (contexts left open), `attempts`, `flaky`, `captures[]` with `label` and run-relative `path`, `video`, `har`, `trace`, `error`).

## `anye2e.perf/1` — `.anye2e/runs/<id>/perf/<spec>.json` and `perf-summary.json`

Per spec: `tests[]` with `requests[]` (`url`, `method`, `status`, `ttfbMs`, `durationMs`,
`bytes`, `serverTiming[]`) and `pages[]` (`url`, `ttfbMs`, `lcpMs`, `cls`, `inpMs`). The summary
holds per-spec metrics (`requests`, `p95TtfbMs`, `maxQueries`, `lcpMs`, `cls`, `inpMs`),
`regressions[]` and `overBudget[]`.

## `anye2e.requirements/1` — `.anye2e/runs/<id>/requirements.json`

`requirements[]` with `id`, `title`, `link`, `e2e` and `unit` (`status`: `passed`, `failed`,
`skipped`, `not-run`, `missing`; `tests[]`) and `gateFailures[]`.

## `anysso.login/1` — consumed from AnySSO

With `auth.provider: 'anysso'`, AnyE2E runs `anysso login <baseURL> --user <user> --json`
and reads the last stdout line. On `ok: true` it uses `files.state` as the storage state and,
when `kind` is `storage`, `files.initScript` as an init script, both in place. On `ok: false`
it stops the run and reports `reason` and `hints`.

## Event log — `.anye2e/runs/<id>/events.ndjson`

One JSON line per step, each with `ts`, `elapsedMs` and `stage`: `run` (`id`, `pid`, `sha`,
`mode`, `version`), `plan` (`event`, `policy`, `selected`, `all`, `why`, `mapRefreshed`),
`playwright` (`pid`), `suite` (`total`), `test_begin` and `test_end` (`spec`, `title`, and on end
`status`, `durationMs`, `error`), `post` (`step`, `code`), `stop_requested`, `error` (`message`)
and `done` (`ok`, `code`, `stopped`).

## `anye2e.state/1` — `npx anye2e status --json`

The event log folded into `state` (`running`, `passed`, `failed`, `stopped`, `interrupted`),
`stage`, `id`, `pid`, `policy`, `total`, `done`, `passed`, `failed`, `skipped`, `current[]` (tests
running now), `failures[]` and `result` (the `done` event).

## `anye2e.run/1` — last line of `npx anye2e run --json`

`ok`, `id`, `policy`, `selected`, `passed`, `failed`, `skipped`, `flaky`, `polluters`, `slow`, `victims`, `status` (commit status state
when published) and the run-relative `results`, `report` and `events` paths.

## `anye2e.preflight/1` — `npx anye2e preflight --json`

`checks[]` with `id` (`laravel-adapter` or `adapter`), `ok`, `dismissed`, `message` and `fix`.
Dismissals live in `.anye2e/preflight.json` with their expiry.
