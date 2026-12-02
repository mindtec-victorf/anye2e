'use strict';
const crypto = require('crypto');

/** Compares two tokens in constant time; an empty or missing value never matches. */
function sameToken(given, expected) {
  if (typeof given !== 'string' || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Fastify plugin `(app: FastifyInstance, opts: { token?: string, factories?: Record<string, (attributes: object, req: FastifyRequest) => Promise<{ id }>> }) => Promise<void>` that serves the AnyE2E test data route POST /_anye2e/factory: none without a token, 401 on a wrong X-AnyE2E-Token, 422 for a model without a factory, else 201 { model, id, attributes } with the record its factory returns. */
async function anye2e(app, opts) {
  const token = opts.token || '';
  const factories = opts.factories || {};
  if (!token) return;
  app.post('/_anye2e/factory', async (req, reply) => {
    if (!sameToken(req.headers['x-anye2e-token'], token)) return reply.code(401).send({ error: 'invalid AnyE2E token' });
    const { model, attributes } = req.body || {};
    const make = typeof model === 'string' && Object.hasOwn(factories, model) ? factories[model] : null;
    if (!make) return reply.code(422).send({ error: `no factory for model "${String(model)}"` });
    const record = await make(attributes || {}, req);
    return reply.code(201).send({ model, id: record.id, attributes: record });
  });
}

module.exports = anye2e;
module.exports.default = anye2e;
