'use strict';
const path = require('path');
const { blankNonCode } = require('./scan');
const { firstExisting, read, sortedUnique } = require('./resolve');

const PATTERNS = [
  /\b(?:import|export)\s[^;'"`]*?\bfrom\s*(['"])([^'"\n]+)\1/g,
  /\bimport\s*(['"])([^'"\n]+)\1/g,
  /\b(?:import|require)\s*\(\s*(['"])([^'"\n]+)\1\s*\)/g,
];
const EXTENSIONS = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.vue'];

/** Maps a relative module specifier to its file candidates. */
function candidates(file, spec) {
  const base = path.posix.join(path.posix.dirname(file), spec);
  return [...EXTENSIONS.map((e) => `${base}${e}`), ...EXTENSIONS.slice(1).map((e) => `${base}/index${e}`)];
}

/** Lists the in-source files a JavaScript or TypeScript file imports through relative specifiers. */
function dependenciesOf(file, ctx) {
  const src = read(file, ctx);
  const code = blankNonCode(src, 'js');
  const withStrings = blankNonCode(src, 'js', { keepStrings: true });
  const deps = [];
  for (const re of PATTERNS) {
    for (const m of withStrings.matchAll(re)) {
      if (!/\S/.test(code.slice(m.index, m.index + 6))) continue;
      if (m[2].startsWith('.')) deps.push(firstExisting(candidates(file, m[2]), ctx));
    }
  }
  return sortedUnique(deps).filter((d) => d !== file);
}

module.exports = { dependenciesOf };
