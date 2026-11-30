# AnyE2E

[![CI](https://github.com/mindtec-victorf/anye2e/actions/workflows/ci.yml/badge.svg)](https://github.com/mindtec-victorf/anye2e/actions/workflows/ci.yml)
[![License: PolyForm Shield 1.0.0](https://img.shields.io/badge/license-PolyForm%20Shield%201.0.0-blue.svg)](LICENSE)
![Node >= 22.13](https://img.shields.io/badge/node-%3E%3D22.13-brightgreen.svg)

**Versioned end-to-end suites for any web stack: run what a change affects, prove the full
suite per commit, and see the performance of every request.**

## Why AnyE2E

- **The suite lives in your repository.** Specs, requirements and the impact map are reviewed
  in pull requests like any other code.
- **Runs what a change affects.** The impact map follows each spec from its routes to the
  handlers and their imports, so a controller change runs the specs that reach it. Doubt
  always runs more, never less.
- **Proof per commit.** A full passing run publishes the `anye2e/full` commit status; branch
  protection or your PR tooling requires it before merging into master.
- **Performance on every run.** Each request's TTFB, size and Server-Timing (including query
  counts) and each page's Web Vitals, against budgets and a local baseline.
- **Requirement coverage.** Tag specs with requirement ids and read a matrix of requirements
  against E2E and unit results.
- **Test guide of a delivery.** `anye2e export guide` turns a run into one HTML file and a PDF:
  each passed test with its steps, screenshots (personal data blurred) and expected result.
- **Built for agents.** A bundled Claude Code skill tells the agent how to explore a screen,
  write specs, keep the map current and deliver a QA report.

## Quick start

```bash
npm i -D anye2e @playwright/test
npx playwright install chromium
npx anye2e init
npx anye2e run --all
```

`npx anye2e preflight` lists what is missing for your stack. For Laravel, the optional adapter
adds test data, test login and query counts:

```bash
composer require --dev anye2e/laravel
echo "ANYE2E_TOKEN=$(openssl rand -hex 16)" >> .env
npx anye2e doctor --adapter
```

## How it works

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

| Event | Default policy |
|---|---|
| Pull request into master | all |
| Other pull requests, pushes, manual runs | affected |

Configure it in `anye2e.config.mjs`; see [configuration](docs/config.md).

## Modes

| Mode | Use | Artifacts |
|---|---|---|
| `basic` | Gate and everyday runs | Screenshot and trace on failure, request performance |
| `medium` | Visual QA | Captures marked with `step.capture()` |
| `full` | Investigation | Video, HAR, traces, full Web Vitals |

## Stacks

The core works with any web application Playwright can open. An adapter adds the route table
(so the map follows server code), test data and login routes, and Server-Timing. Laravel 8–13
has an official adapter; for other stacks the agent can build one from the
[adapter contract](docs/adapter-contract.md), checked by `npx anye2e doctor --adapter`.

## Documentation

- [Configuration and commands](docs/config.md)
- [Adapter contract](docs/adapter-contract.md)
- [File schemas](docs/schemas.md)
- [Agent skill](skills/e2e/SKILL.md)

## Contributing

Adapters for new stacks are the most wanted contribution. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[PolyForm Shield 1.0.0](LICENSE): free to use and change, including at work; selling it or offering a competing product is not allowed.
