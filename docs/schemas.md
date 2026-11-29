# File schemas

## `anye2e.map/1` — `anye2e.map.json` (versioned)

```json
{ "schema": "anye2e.map/1", "inputs": "sha256:…", "generated": { "<spec>": ["<file>"] }, "curated": { "<spec>": ["<file>"] } }
```

`inputs` hashes what determines `generated` (routes used, route names per spec, dependency
edges). Keys and lists are sorted.

## `anye2e.results/1` — `.anye2e/runs/<id>/results.json`

`run` (`id`, `event`, `policy`, `mode`, `sha`, `startedAt`, `finishedAt`), `selection`
(`all`, `specs`, `reasons`, `why`) and `tests[]` (`spec`, `title`, `tags`, `profile`, `status`,
`durationMs`, `captures[]` with `label` and run-relative `path`, `video`, `har`, `trace`, `error`).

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
