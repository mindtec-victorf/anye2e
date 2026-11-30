'use strict';
const fs = require('fs');
const path = require('path');
const { blankNonCode } = require('./scan');
const { firstExisting, read, sortedUnique } = require('./resolve');

const VIEW_CALL = /(?:\bview|View::make|View::first|->view|->make)\s*\(\s*\[?\s*(['"])([\w.\-/]+)\1/g;
const BLADE_DIRECTIVE = /@(?:extends|include|includeIf|includeWhen|includeUnless|includeFirst|component|each)\s*\(\s*(?:[^,'")]*,\s*)?\[?\s*(['"])([\w.\-/]+)\1/g;
const BLADE_COMPONENT = /<x-([\w.\-]+)/g;
const psr4Cache = new Map();

/** Reads the PSR-4 prefix map from composer.json, longest prefixes first. */
function psr4(cwd) {
  if (psr4Cache.has(cwd)) return psr4Cache.get(cwd);
  let map = [];
  const file = path.join(cwd, 'composer.json');
  if (fs.existsSync(file)) {
    const json = JSON.parse(fs.readFileSync(file, 'utf8'));
    const entries = { ...(json.autoload || {})['psr-4'], ...(json['autoload-dev'] || {})['psr-4'] };
    map = Object.entries(entries).flatMap(([prefix, dirs]) => [].concat(dirs).map((d) => [prefix, d.replace(/\/?$/, '/')]));
    map.sort((a, b) => b[0].length - a[0].length);
  }
  psr4Cache.set(cwd, map);
  return map;
}

/** Maps a fully qualified class name to its PSR-4 file path candidates. */
function classCandidates(fqn, ctx) {
  const name = fqn.replace(/^\\/, '');
  return psr4(ctx.cwd).filter(([prefix]) => name.startsWith(prefix)).map(([prefix, dir]) => `${dir}${name.slice(prefix.length).replace(/\\/g, '/')}.php`);
}

/** Maps a dotted view name to its template file candidates. */
function viewCandidates(name) {
  if (name.includes('::')) return [];
  const base = `resources/views/${name.replace(/\./g, '/')}`;
  return [`${base}.blade.php`, `${base}.php`];
}

/** Maps a Blade component tag name to its template file candidates. */
function componentCandidates(tag) {
  const base = `resources/views/components/${tag.replace(/\./g, '/')}`;
  return [`${base}.blade.php`, `${base}/index.blade.php`];
}

/** Collects the import aliases of a PHP file, mapping short names to fully qualified names. */
function aliasesOf(code) {
  const aliases = new Map();
  for (const m of code.matchAll(/^\s*use\s+(?!function\b|const\b)([^;{]+?)(?:\{([^}]*)\})?\s*;/gm)) {
    const head = m[1].trim();
    const parts = m[2] !== undefined ? m[2].split(',').map((p) => `${head}${p.trim()}`) : head.split(',').map((p) => p.trim());
    for (const part of parts.filter(Boolean)) {
      const [fqn, alias] = part.split(/\s+as\s+/i).map((s) => s.trim());
      aliases.set(alias || fqn.split('\\').pop(), fqn.replace(/^\\/, ''));
    }
  }
  return aliases;
}

/** Lists the class names a PHP file references, fully qualified through its namespace and aliases. */
function referencedClasses(code) {
  const ns = (/^\s*namespace\s+([\w\\]+)\s*;/m.exec(code) || [])[1] || '';
  const aliases = aliasesOf(code);
  const out = new Set(aliases.values());
  const body = code.replace(/^\s*(use|namespace)\s+[^;]+;/gm, '');
  for (const m of body.matchAll(/(?<![\w\\$>:])(\\?[A-Za-z_]\w*(?:\\[A-Za-z_]\w*)*)/g)) {
    const token = m[1];
    if (!/[A-Z]/.test(token[0]) && !token.includes('\\')) continue;
    if (token.startsWith('\\')) { out.add(token.slice(1)); continue; }
    const [first, ...rest] = token.split('\\');
    if (aliases.has(first)) out.add([aliases.get(first), ...rest].join('\\'));
    else out.add(ns ? `${ns}\\${token}` : token);
  }
  return [...out];
}

/** Lists the in-source files a PHP or Blade file depends on through imports, class references, views and components. */
function dependenciesOf(file, ctx) {
  const src = read(file, ctx);
  const withStrings = blankNonCode(src, 'php', { keepStrings: true });
  const deps = [];
  const views = file.endsWith('.blade.php') ? [...withStrings.matchAll(BLADE_DIRECTIVE)] : [...withStrings.matchAll(VIEW_CALL)];
  for (const m of views) deps.push(firstExisting(viewCandidates(m[2]), ctx));
  if (file.endsWith('.blade.php')) {
    for (const m of src.matchAll(BLADE_COMPONENT)) deps.push(firstExisting(componentCandidates(m[1]), ctx));
  } else {
    for (const fqn of referencedClasses(blankNonCode(src, 'php'))) deps.push(firstExisting(classCandidates(fqn, ctx), ctx));
  }
  return sortedUnique(deps).filter((d) => d !== file);
}

/** Resolves a fully qualified class name to its repository file through the PSR-4 map, or null. */
function classFile(fqn, cwd) {
  const ctx = { cwd, sources: [''] };
  return classCandidates(fqn, ctx).find((c) => fs.existsSync(path.join(cwd, c))) || null;
}

module.exports = { dependenciesOf, classFile };
