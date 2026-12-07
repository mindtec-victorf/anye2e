# Configuration

`anye2e.config.mjs` exports `defineConfig({...})`. Every key is optional except `baseURL`.

| Key | Default | Meaning |
|---|---|---|
| `baseURL` | — | Application under test. |
| `runOn` | `'local'` | `'local'` (developer machine) or `'ci'` (generated workflow). |
| `hosts` | `localhost`, `127.0.0.1`, `*.test`, `*.localhost` | Allowlist checked before any browser starts. |
| `specs` | `'e2e/specs'` | Spec directory. |
| `events` | `{ 'pr:master': 'all', pr, push, manual: 'affected' }` | Policy per event; `<event>:<branch>` wins over `<event>`. |
| `impact.sources` | `['app','src','resources','lib']` | Directories followed by the impact map. |
| `impact.global` | `[]` | Globs whose change runs everything. |
| `impact.curated` | `null` | Command that prints the curated part of the map for the current code: a JSON object from each spec to the files whose change selects it. It joins the stored map on every affected run. |
| `impact.ignore` | `[]` | Globs of changed files that select no spec, such as unit tests and generated files. |
| `impact.always` | `[]` | Globs of specs that run in every affected run with a change left after `impact.ignore`: the few specs that prove the core flows. |
| `impact.unmapped` | `'tagged-then-all'` | Changed source file outside the map: `tagged-then-all`, `all` or `none`. |
| `adapter.routes` | `null` | Command printing the route table; Laravel's `php artisan route:list --json` is read natively. |
| `adapter.token` | `null` | Token for test routes; usually `process.env.ANYE2E_TOKEN`. |
| `adapter.productionProbe` | `null` | Non-test URL where test routes must be absent. |
| `profiles` | `{}` | `name: { user, attributes? }` sessions prepared before the run. |
| `auth.provider` | `'app'` | `'app'` (adapter login) or `'anysso'`. |
| `auth.anyssoConfig` | `null` | AnySSO config path outside the repository; `$ANYSSO_CONFIG` also works. |
| `data` | `'adapter'` | `'adapter'` or `'ui'` (create records through the screen). |
| `modes.default` | `'basic'` | `basic`, `medium` or `full`. |
| `perf.budgets` | `{}` | `ttfb`, `lcp`, `cls`, `inp`, `queries`. |
| `perf.failOnBudget` | `false` | Turn budget hits into a failed run. |
| `perf.regressionThreshold` | `0.25` | Ratio over the local baseline that counts as a regression. |
| `requirements.file` | `'e2e/requirements.yaml'` | Requirement list. |
| `requirements.unitReports` | `[]` | Globs of unit JUnit reports. |
| `requirements.gate` | `null` | `'every-requirement-has-passing-e2e'` fails full runs with uncovered requirements. |
| `network.replay` | `null` | Directory of recorded HAR files replayed instead of a live API. |
| `recordings.dir` | `null` | Directory of the specs' recordings (`anye2e/replay`), one `<spec path without .spec.ext>.json` per spec; `anye2e recordings stale` reads it. |
| `recordings.ignore` | `[]` | Globs of changed files that never make a recording old, such as screen code when a recording keeps only server answers. |
| `blur` | `{ selectors: [], patterns: [], columns: [] }` | What captures and failure screenshots hide besides the built-in personal data: CSS selectors, regular expression sources for text (account numbers, balances) and table headers whose cells are hidden. |
| `status.context` | `'anye2e/full'` | Commit status name. |
| `status.publish` | `'auto'` | `'auto'` or `'off'`. |
| `status.reportUrl` | `null` | Link template with `{run}` and `{sha}`. |
| `budget.minutes` | `null` | Run-time budget: the Playwright run stops past it (`--global-timeout`) and `run` says it went over. |
| `linux` | `{ cpus: 2, memory: '3g' }` | Resources of the `run --linux` container. |
| `insecure` | `false` | Accept invalid TLS certificates. |
| `playwright` | `{}` | JSON values merged into the generated Playwright config; assertions time out after 2 s unless `playwright.expect.timeout` says otherwise. |
| `playwrightConfig` | `null` | Path of the project's own Playwright config. When set, `run` uses it as is (projects, setup, `use`, the app it starts) instead of a generated one, adds the AnyE2E, JUnit and line reporters and the run's artifacts folder, and skips the reachability check, since the config starts the app. Profile sessions are not prepared. |
| `environments` | `{}` | Named overrides selected with `--env <name>`. |

## Commands

| Command | Does |
|---|---|
| `npx anye2e init [--run-on local\|ci] [--hook]` | Scaffold config, example spec, requirements, workflow or hook. |
| `npx anye2e run [--all] [--event e] [--base ref] [--mode m] [--env name] [--shard i/n] [--record-network] [--repeat n] [--cpu n] [--isolation] [--linux] [--events] [--json] [-- <playwright args>]` | Select, run and report; `--events` streams the event log, `--json` ends with the run result, and the arguments after `--` go to Playwright Test. `--repeat n` runs each test n times and lists as flaky the tests whose outcomes mix passed and failed; `--cpu n` slows the CPU of every Chromium page n times (projects with their own fixtures call `throttleCpu(context)`). `--isolation` reruns each failed test alone (up to 10) and lists those that pass as victims. `--linux` runs the same command in the official Playwright Linux image with the `linux` resources, on the working tree as it is; needs Docker and `playwrightConfig`. |
| `npx anye2e preflight [--json] [--dismiss id] [--hours n]` | List missing pieces (adapter) with the install command; `--dismiss` silences one for 8 hours. |
| `npx anye2e impact [--json]` | Show the selection and its reasons. |
| `npx anye2e status [--run id] [--json]` | State of the latest run from its event log. |
| `npx anye2e stop [--run id]` | Stop a running run. |
| `npx anye2e requirement add --id <ref>-<rule> --title T [--url U] [--link L] [--json]` | Add a requirement, such as a comment left on a screen, and list the specs that visit the route of `--url`. |
| `npx anye2e export flow [--run id] [--out dir] [--json]` | Turn the captures of passed tests into AnyFlow flows and the `build.sh` that builds them. |
| `npx anye2e draft spec --flow <folder> --url <start path> [--out file]` | Write a spec draft from an AnyFlow flow. |
| `npx anye2e map [--check]` | Write or check `anye2e.map.json`. |
| `npx anye2e verify [--sha HEAD]` | Check the `anye2e/full` status of a commit. |
| `npx anye2e report [--run id]` | Regenerate the HTML report. |
| `npx anye2e perf accept [--spec path]` | Accept pending performance baselines. |
| `npx anye2e doctor [--adapter]` | Environment or adapter conformance checks. |

Exit codes: `0` ok, `1` tests or checks failed, `2` usage or config error, `3` missing
dependency, `4` host refused.
