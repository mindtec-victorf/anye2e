'use strict';
const path = require('path');
const { blankNonCode } = require('./scan');
const { firstExisting, read, sortedUnique } = require('./resolve');

/** Maps a dotted module path to its file candidates. */
function moduleCandidates(modulePath) {
  const base = modulePath.replace(/\./g, '/');
  return [`${base}.py`, `${base}/__init__.py`];
}

/** Resolves a possibly relative module name against the importing file. */
function absoluteModule(file, name) {
  const dots = /^\.*/.exec(name)[0].length;
  if (!dots) return name;
  let dir = path.posix.dirname(file);
  for (let k = 1; k < dots; k++) dir = path.posix.dirname(dir);
  const rest = name.slice(dots);
  return [dir === '.' ? '' : dir.replace(/\//g, '.'), rest].filter(Boolean).join('.');
}

/** Lists the in-source files a Python module imports, including the packages along each imported path. */
function dependenciesOf(file, ctx) {
  const code = blankNonCode(read(file, ctx), 'python');
  const deps = [];
  const addModule = (mod) => {
    const parts = mod.split('.');
    for (let k = 1; k <= parts.length; k++) deps.push(firstExisting(moduleCandidates(parts.slice(0, k).join('.')), ctx));
  };
  for (const m of code.matchAll(/^[ \t]*from\s+(\.*[\w.]*)\s+import\s+(\([^)]*\)|[^\n]+)/gm)) {
    const mod = absoluteModule(file, m[1]);
    if (mod) addModule(mod);
    for (const name of m[2].replace(/[()]/g, '').split(',').map((n) => n.trim().split(/\s+as\s+/)[0]).filter(Boolean)) {
      deps.push(firstExisting(moduleCandidates(mod ? `${mod}.${name}` : name), ctx));
    }
  }
  for (const m of code.matchAll(/^[ \t]*import\s+([\w., \t]+)$/gm)) {
    for (const mod of m[1].split(',').map((n) => n.trim().split(/\s+as\s+/)[0]).filter(Boolean)) addModule(mod);
  }
  return sortedUnique(deps).filter((d) => d !== file);
}

module.exports = { dependenciesOf };
