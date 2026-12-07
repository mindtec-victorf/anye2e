<p align="center">
  <img src="docs/media/logo.svg" width="112" alt="AnyE2E logo">
</p>

<h1 align="center">AnyE2E</h1>

<p align="center"><b>End-to-end tests that live in your repository, run only what a change affects, and flag the slow request before it ships.</b></p>

<p align="center">
  <a href="https://github.com/mindtec-victorf/anye2e/actions/workflows/ci.yml"><img src="https://github.com/mindtec-victorf/anye2e/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue.svg" alt="License: AGPL-3.0"></a>
  <img src="https://img.shields.io/badge/node-%3E%3D22.13-brightgreen.svg" alt="Node >= 22.13">
  <br>
  <img src="https://img.shields.io/badge/Windows-supported-0078D6?logo=windows&logoColor=white" alt="Windows">
  <img src="https://img.shields.io/badge/WSL-supported-4E9A06?logo=linux&logoColor=white" alt="WSL">
  <img src="https://img.shields.io/badge/macOS-supported-000000?logo=apple&logoColor=white" alt="macOS">
  <img src="https://img.shields.io/badge/Linux-supported-FCC624?logo=linux&logoColor=black" alt="Linux">
  <br>
  <img src="https://img.shields.io/badge/Claude_Code-plugin-D97757?logo=anthropic&logoColor=white" alt="Claude Code">
  <img src="https://img.shields.io/badge/Codex-CLI-412991?logo=openai&logoColor=white" alt="Codex">
  <img src="https://img.shields.io/badge/Cursor-CLI-000000?logo=cursor&logoColor=white" alt="Cursor">
  <img src="https://img.shields.io/badge/Gemini_CLI-CLI-8E75B2?logo=googlegemini&logoColor=white" alt="Gemini CLI">
  <img src="https://img.shields.io/badge/any_agent-JSON_CLI-555555" alt="Any agent">
</p>

![A branch changes one controller; anye2e impact selects the two specs that reach it, anye2e run passes them and reports that the benefits list went from 3 to 23 queries](docs/media/affected-run.gif)

The suite is code in your repository, reviewed in pull requests. AnyE2E maps each spec to the
routes, handlers and imports it reaches, so a change runs the specs it can break, with Playwright
underneath, and measures every request while it runs.

- **Runs what a change affects.** A controller change runs the specs that reach it. When in
  doubt it runs more, never less.
- **Proof per commit.** A full passing run publishes the `anye2e/full` commit status; require it
  before merging into master.
- **Performance on every run.** TTFB, size and query counts per request, Web Vitals per page,
  against budgets and a local baseline.
- **Requirement coverage.** Tag specs with requirement ids and read a matrix of requirements
  against E2E and unit results.
- **Test guide of a delivery.** `anye2e export guide` turns a run into one HTML file and a PDF,
  with steps, screenshots (personal data blurred) and expected results.
- **Built for agents.** A bundled skill tells the agent how to explore a screen, write specs, keep
  the map current and deliver a QA report.

## Install

```bash
npm i -D github:mindtec-victorf/anye2e#semver:^1.2 @playwright/test
npx playwright install chromium
npx anye2e init
```

For Laravel 8–13, the optional adapter adds test data, test login and query counts:

```bash
composer config repositories.anye2e git https://github.com/mindtec-victorf/anye2e.git
composer require --dev anye2e/laravel:^1.1
echo "ANYE2E_TOKEN=$(openssl rand -hex 16)" >> .env
npx anye2e doctor --adapter
```

In Claude Code, add the plugin too:

```
/plugin marketplace add mindtec-victorf/anye2e
/plugin install anye2e@anye2e
```

## Use

```bash
npx anye2e run --all       # the whole suite
npx anye2e impact          # which specs this branch affects, and why
npx anye2e run             # run them
```

`npx anye2e preflight` lists what is missing for your stack, with the command that installs it.

**From any agent:** tell it to run `npx anye2e run --json` and read
[SKILL.md](skills/e2e/SKILL.md). Claude Code reads it on its own.

**In CI:** `npx anye2e init --run-on ci` writes the workflow. Pull requests into master run every
spec; other pull requests and pushes run the affected ones.

```mermaid
flowchart LR
    E[Event: pr, push, manual] --> P{Policy}
    P -- all --> A[Every spec]
    P -- affected --> M[anye2e.map.json × git diff]
    M --> S[Selected specs]
    A --> R[Playwright]
    S --> R
    R --> O[results · perf · requirements · report]
    O --> C[anye2e/full status on full runs]
```

| Mode | Use | Artifacts |
|---|---|---|
| `basic` | Gate and everyday runs | Screenshot and trace on failure, request performance |
| `medium` | Visual QA | Captures marked with `step.capture()` |
| `full` | Investigation | Video, HAR, traces, full Web Vitals |

## Works on

Any web application Playwright can open, on Windows, WSL, macOS and Linux. Requires Node.js 22.13
or newer. Laravel 8–13 has an official adapter, and Fastify servers get the factory route from the
`anye2e/fastify` plugin; for other stacks the agent can build one from the
[adapter contract](docs/adapter-contract.md), checked by `npx anye2e doctor --adapter`.

## Learn more

- [SKILL.md](skills/e2e/SKILL.md): how an agent runs a QA session with AnyE2E.
- [docs/config.md](docs/config.md): configuration keys, commands and exit codes.
- [docs/adapter-contract.md](docs/adapter-contract.md): what an adapter for a new stack provides.
- [docs/schemas.md](docs/schemas.md): the files a run writes.
- [CONTRIBUTING.md](CONTRIBUTING.md): adapters for new stacks are the most wanted contribution.

## License

The code is licensed under the [AGPL-3.0](LICENSE): anyone may use, study, change and redistribute it.

Anyone who offers the software as a network service, changed or not, must publish the source code of their changes under the AGPL.

A commercial license is available for companies that cannot use the AGPL or want other terms. To ask for one, open an issue in this repository titled "Commercial license".
