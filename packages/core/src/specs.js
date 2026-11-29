'use strict';
const fs = require('fs');
const path = require('path');
const { blankNonCode, literalAt } = require('./imports/scan');

const SPEC_FILE = /\.(spec|test)\.(ts|tsx|js|jsx|mjs|cjs)$/;
const VISIT = /(?<![\w$.])visit\s*\(/g;
const TITLE = /(?<![\w$.])test(\.(describe|only|skip|fixme|serial|parallel))*\s*\(/g;
const TAG = /@([A-Za-z0-9][A-Za-z0-9._-]*)/g;

/** Converts a path to the repository-relative POSIX form used across AnyE2E files. */
function toPosix(cwd, file) {
  return path.relative(cwd, file).split(path.sep).join('/');
}

/** Lists spec files under a directory recursively. */
function specFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'node_modules') out.push(...specFiles(p)); } else if (SPEC_FILE.test(e.name)) out.push(p);
  }
  return out;
}

/** Reads the first argument of every call matching a pattern, yielding the literal or null when it is not literal. */
function firstArguments(src, pattern) {
  const code = blankNonCode(src, 'js');
  const withStrings = blankNonCode(src, 'js', { keepStrings: true });
  const out = [];
  for (const m of code.matchAll(pattern)) {
    let k = m.index + m[0].length;
    while (/\s/.test(withStrings[k] || '')) k++;
    const lit = literalAt(withStrings, k);
    if (!lit) { out.push(null); continue; }
    let j = lit.end;
    while (/\s/.test(withStrings[j] || '')) j++;
    out.push(withStrings[j] === ',' || withStrings[j] === ')' ? lit.value : null);
  }
  return out;
}

/** Discovers the specs of a project with the route names they visit, their requirement tags and whether any visit is dynamic. */
function discoverSpecs(cwd, specsDir) {
  return specFiles(path.join(cwd, specsDir))
    .map((file) => {
      const src = fs.readFileSync(file, 'utf8');
      const visits = firstArguments(src, VISIT);
      const tags = new Set();
      for (const title of firstArguments(src, TITLE)) if (title) for (const t of title.matchAll(TAG)) tags.add(t[1]);
      return {
        file: toPosix(cwd, file),
        routes: [...new Set(visits.filter(Boolean))].sort(),
        tags: [...tags].sort(),
        dynamic: visits.includes(null),
      };
    })
    .sort((a, b) => a.file.localeCompare(b.file));
}

module.exports = { discoverSpecs, toPosix };
