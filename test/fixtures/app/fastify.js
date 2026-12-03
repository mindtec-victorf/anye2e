'use strict';
const app = require('fastify')();

app.register(require('../../../packages/core/src/fastify'), { token: process.env.ANYE2E_TOKEN || 'secret', factories: {} });
app.listen({ port: 0, host: '127.0.0.1' }).then(() => console.log(`listening ${app.server.address().port}`));
