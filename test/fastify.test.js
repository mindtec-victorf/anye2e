'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Fastify = require('fastify');
const anye2e = require('../packages/core/src/fastify');

/** Builds a Fastify app with the plugin registered under the given options. */
async function appWith(opts) {
  const app = Fastify();
  await app.register(anye2e, opts);
  app.get('/screen', async () => 'ok');
  await app.ready();
  return app;
}

/** Posts a factory request with optional token and extra headers. */
function factory(app, body, token, headers = {}) {
  return app.inject({ method: 'POST', url: '/_anye2e/factory', payload: body, headers: { ...(token ? { 'x-anye2e-token': token } : {}), ...headers } });
}

test('factory creates through the registered function and answers 201', async () => {
  const app = await appWith({ token: 'secret', factories: { Deal: async (attrs, req) => ({ id: 7, ...attrs, by: req.headers.authorization }) } });
  const res = await factory(app, { model: 'Deal', attributes: { name: 'Bakery' } }, 'secret', { authorization: 'Bearer jwt' });
  assert.equal(res.statusCode, 201);
  assert.deepEqual(res.json(), { model: 'Deal', id: 7, attributes: { id: 7, name: 'Bakery', by: 'Bearer jwt' } });
});

test('factory refuses a missing or wrong token with 401', async () => {
  const app = await appWith({ token: 'secret', factories: { Deal: async () => ({ id: 1 }) } });
  assert.equal((await factory(app, { model: 'Deal' }, null)).statusCode, 401);
  assert.equal((await factory(app, { model: 'Deal' }, 'secreT')).statusCode, 401);
});

test('factory answers 422 for a model without a factory', async () => {
  const app = await appWith({ token: 'secret', factories: {} });
  const res = await factory(app, { model: 'User' }, 'secret');
  assert.equal(res.statusCode, 422);
  assert.match(res.json().error, /no factory for model "User"/);
});

test('factory answers 422 when the model is not a string', async () => {
  const app = await appWith({ token: 'secret', factories: {} });
  assert.equal((await factory(app, { model: ['toString'] }, 'secret')).statusCode, 422);
  assert.equal((await factory(app, { model: 'toString' }, 'secret')).statusCode, 422);
});

test('without a token the plugin registers no route', async () => {
  const app = await appWith({ token: '', factories: { Deal: async () => ({ id: 1 }) } });
  assert.equal((await factory(app, { model: 'Deal' }, '')).statusCode, 404);
  assert.equal((await app.inject('/screen')).statusCode, 200);
});

test('login route is not provided', async () => {
  const app = await appWith({ token: 'secret', factories: {} });
  const res = await app.inject({ method: 'POST', url: '/_anye2e/login', headers: { 'x-anye2e-token': 'secret' } });
  assert.equal(res.statusCode, 404);
});
