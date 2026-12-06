'use strict';
const crypto = require('crypto');

const RULES = [
  { re: /\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, fake: (h) => `token-${h}` },
  { re: /\bBearer\s+[\w.~+/-]+=*/g, fake: (h) => `Bearer token-${h}` },
  { re: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, fake: (h) => `u${h}@example.test` },
  { re: /\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, fake: (h) => digits(h, '00.000.000/0000-00') },
  { re: /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, fake: (h) => digits(h, '000.000.000-00') },
  { re: /\(\d{2}\)\s?9?\d{4}-\d{4}\b/g, fake: (h) => digits(h, '(00) 90000-0000') },
];

/** Fills the zeros of a mask with digits taken from a hex hash, keeping the mask's punctuation. */
function digits(hash, mask) {
  let i = 0;
  return mask.replace(/0/g, () => String(parseInt(hash[i++ % hash.length], 16) % 10));
}

/** Replaces tokens (JWT, Bearer), e-mails, CNPJ, CPF and Brazilian phones in a text with placeholders of the same shape, the same value always giving the same placeholder, and leaves alone any value listed in `keep` (what the test itself wrote). */
function scrub(text, keep = new Set()) {
  if (typeof text !== 'string' || !text) return text;
  let out = text;
  for (const { re, fake } of RULES) out = out.replace(re, (v) => (keep.has(v) ? v : fake(crypto.createHash('sha256').update(v).digest('hex').slice(0, 8))));
  return out;
}

module.exports = { scrub };
