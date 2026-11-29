'use strict';
const php = require('./php');
const js = require('./js');
const python = require('./python');

/** Picks the import extractor for a file by its extension, or null when the language has no explicit imports. */
function extractorFor(file) {
  if (file.endsWith('.php')) return php;
  if (/\.(ts|tsx|js|jsx|mjs|cjs|vue)$/.test(file)) return js;
  if (file.endsWith('.py')) return python;
  return null;
}

/** Lists the entry file and every in-source file it reaches through imports, sorted. */
function dependencyClosure(entry, ctx) {
  const seen = new Set([entry]);
  const queue = [entry];
  while (queue.length) {
    const file = queue.shift();
    const extractor = extractorFor(file);
    if (!extractor) continue;
    for (const d of extractor.dependenciesOf(file, ctx)) if (!seen.has(d)) { seen.add(d); queue.push(d); }
  }
  return [...seen].sort();
}

module.exports = { dependencyClosure, extractorFor };
