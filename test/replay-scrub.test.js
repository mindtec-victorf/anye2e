'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { scrub } = require('../packages/core/src/replay/scrub');

test('scrub replaces tokens, e-mails, CPF, CNPJ and phones with stable placeholders of the same shape', () => {
  const text = '{"token":"eyJhbGc.eyJzdWIi.sig-1","auth":"Bearer abc.def","email":"maria@acme.com.br","cpf":"123.456.789-09","cnpj":"12.345.678/0001-90","fone":"(27) 99876-5432"}';
  const out = scrub(text);
  for (const real of ['eyJhbGc', 'abc.def', 'maria@acme.com.br', '123.456.789-09', '12.345.678/0001-90', '99876-5432']) assert.ok(!out.includes(real), real);
  assert.match(out, /"email":"u[0-9a-f]{8}@example\.test"/);
  assert.match(out, /"cpf":"\d{3}\.\d{3}\.\d{3}-\d{2}"/);
  assert.match(out, /"cnpj":"\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}"/);
  assert.match(out, /"fone":"\(\d{2}\) \d{5}-\d{4}"/);
  assert.equal(scrub(text), out);
  assert.equal(scrub('{"a":"maria@acme.com.br"}'), scrub('{"b":"maria@acme.com.br"}').replace('"b"', '"a"'));
});

test('scrub keeps the values the test wrote', () => {
  const out = scrub('ana@if.test and maria@acme.com', new Set(['ana@if.test']));
  assert.match(out, /^ana@if\.test and u[0-9a-f]{8}@example\.test$/);
});
