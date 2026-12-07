# Contributing

## Development

```bash
npm ci
npx playwright install chromium
npm test
composer install && composer test
```

## Code style

- English everywhere: code, names, messages, docs, tests, commits.
- The only comments allowed are one-sentence docblocks right above a function, class or
  method, stating its objective. `test/hygiene.test.js` enforces it for JavaScript and PHP.
- Examples use neutral names (`acme.com`, `benefits`, `localhost`).

## Adapters

A new stack adapter lives in `packages/<stack>/`, follows
[docs/adapter-contract.md](docs/adapter-contract.md), ships with tests in its own ecosystem,
and passes `npx anye2e doctor --adapter` against an example application.

## Pull requests

Opening a pull request means you accept the [CLA](CLA.md).
