# Adapter contract

An adapter connects AnyE2E to a server stack. It has three parts; only the route table is
required.

## 1. Route table (required)

A command, configured in `adapter.routes`, that prints a JSON array to stdout:

```json
[
  { "name": "benefits.index", "uri": "/benefits", "methods": ["GET"], "file": "app/Http/Controllers/BenefitController.php" },
  { "name": "benefits.edit", "uri": "/benefits/{id}/edit", "methods": ["GET"], "file": "app/Http/Controllers/BenefitController.php" }
]
```

- `name`: route name used by `visit()`; `null` for unnamed routes.
- `uri`: path with `{param}` and `{param?}` placeholders.
- `file`: repository-relative path of the code that handles the route, or `null`.
- Test routes (`/_anye2e/*`) are excluded.
- Laravel's own `php artisan route:list --json` output is also accepted: AnyE2E maps each
  action to its file through the PSR-4 map of `composer.json`.

## 2. Test data and login (required for `data: 'adapter'` and `auth.provider: 'app'`)

Both routes exist only in local and testing environments, only when a token is configured,
and both require the header `X-AnyE2E-Token: <token>`. Without a valid token they answer 401
or 403; outside test environments they do not exist (404).

`POST /_anye2e/factory`

```json
{ "model": "Benefit", "attributes": { "name": "E2E_20260101_120000_000_w0n01a3" } }
```

Answers `201` with `{ "model": "Benefit", "id": 12, "attributes": { ... } }`. Uses the stack's
factory for the model when there is one, otherwise creates the record from the attributes.

`POST /_anye2e/login`

```json
{ "user": "admin", "attributes": {} }
```

Authenticates the user (creating it from `attributes` when needed) and answers `200` with
`{ "id": 3 }` and the session cookie set.

## 3. Server-Timing (optional)

Every response carries `Server-Timing: app;dur=<ms>, db;dur=<ms>;desc="queries=<n>"`. The
`queries` count drives the most reliable performance budget.

## Conformance

`npx anye2e doctor --adapter` checks the route table, both test routes with and without the
token and, when `adapter.productionProbe` is set, that both routes answer 404 there.
