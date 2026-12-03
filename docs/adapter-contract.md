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

## 2. Test data and login

`POST /_anye2e/factory` is required for `data: 'adapter'`; `POST /_anye2e/login` for
`auth.provider: 'app'`. With `auth.provider: 'anysso'` the adapter needs no login route.

Both routes exist only in local and testing environments, only when a token is configured,
and both require the header `X-AnyE2E-Token: <token>`. Without a valid token they answer 401
or 403; outside test environments they do not exist (404).

`POST /_anye2e/factory`

```json
{ "model": "Benefit", "attributes": { "name": "E2E_20260101_120000_000_w0n01a3" } }
```

Answers `201` with `{ "model": "Benefit", "id": 12, "attributes": { ... } }`. Uses the stack's
factory for the model when there is one, otherwise creates the record from the attributes. A model
the adapter cannot create answers `422`.

The request carries the credentials of the test's profile: `Authorization: Bearer <token>` for an
AnySSO single-page app session, otherwise the profile's session cookies. An adapter that creates
records on behalf of a person authenticates the request with them, as the application does for its
own API.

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

`npx anye2e doctor --adapter` checks the route table, the test routes in use with and without the
token and, when `adapter.productionProbe` is set, that they answer 404 there. The factory passes
the check with `201` or with `422` for the probe model.

## Fastify

`anye2e/fastify` is a Fastify plugin that serves the factory route:

```js
import anye2e from 'anye2e/fastify';

if (testEnvironment) {
  await app.register(anye2e, {
    token: process.env.ANYE2E_TOKEN,
    factories: { Deal: (attributes, req) => createDeal(attributes, req) },
  });
}
```

Each factory receives the attributes and the request, whose headers carry the profile's
credentials, and returns the record with its `id`. With an empty token the plugin registers no
route. It serves no login route: use `auth.provider: 'anysso'`. The route table stays a command of
the application, since screens of a single-page app are declared by its router.
