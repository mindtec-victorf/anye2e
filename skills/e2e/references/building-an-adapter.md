# Building an adapter

Read `docs/adapter-contract.md` in the AnyE2E repository; it is the complete contract.

1. Create `e2e/adapter/` in the application, loaded only when the environment is local or
   testing and a token is configured.
2. Implement, in the stack's own language:
   - a command that prints the route table as JSON;
   - `POST /_anye2e/factory` for `data: 'adapter'` and `POST /_anye2e/login` for
     `auth.provider: 'app'`, both requiring `X-AnyE2E-Token`; Fastify servers register the
     `anye2e/fastify` plugin for the factory and sign in through AnySSO;
   - optionally, a `Server-Timing` header with `app` and `db` entries.
3. Point `adapter.routes` in `anye2e.config.mjs` at the route command.
4. Run `npx anye2e doctor --adapter`. Every line must be `ok` before the adapter is used;
   set `adapter.productionProbe` to a non-test URL to prove the routes are absent there.
5. Offer the adapter to the AnyE2E repository; open an issue or pull request only after an
   explicit yes from the user.
