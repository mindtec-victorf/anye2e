'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const BANNED = /\b(todo|fixme|workaround|hack|xxx)\b|note:|@throws/i;
const JS_DECL = [
  /^(export\s+)?(async\s+)?function\b/,
  /^(export\s+)?class\b/,
  /^(static\s+)?(async\s+)?(get\s+|set\s+)?#?[A-Za-z_$][\w$]*\s*\([^)]*\)\s*\{/,
  /^(const|let)\s+[A-Za-z_$][\w$]*\s*=\s*(async\s*)?(\(|function\b|[A-Za-z_$][\w$]*\s*=>)/,
];
const PHP_DECL = /^((public|protected|private|static|abstract|final|readonly)\s+)*(function|class|interface|trait|enum)\b/;

/** Lists files with the given extensions under the given directories. */
function filesUnder(dirs, exts) {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (!['node_modules', 'vendor', 'fixtures'].includes(e.name)) walk(p); } else if (exts.some((x) => p.endsWith(x))) out.push(p);
    }
  };
  dirs.map((d) => path.join(ROOT, d)).filter((d) => fs.existsSync(d)).forEach(walk);
  return out;
}

/** Finds every comment in a source file with its text and the offset where it ends. */
function commentsOf(src, lang) {
  const found = [];
  let i = src.startsWith('#!') || src.startsWith('<?php') ? src.indexOf('\n') : 0;
  const skipQuoted = (q) => {
    i++;
    while (i < src.length && src[i] !== q) i += src[i] === '\\' ? 2 : 1;
    i++;
  };
  const regexAllowed = () => {
    let k = i - 1;
    while (k >= 0 && /\s/.test(src[k])) k--;
    return k < 0 || /[=(,:;!&|?{}[\]+\-*%<>~^]/.test(src[k]) || /\b(return|typeof|case|in|of)$/.test(src.slice(Math.max(0, k - 6), k + 1));
  };
  const skipTemplate = () => {
    i++;
    while (i < src.length && src[i] !== '`') {
      if (src[i] === '\\') { i += 2; continue; }
      if (src[i] === '$' && src[i + 1] === '{') { i += 2; scan('}'); i++; continue; }
      i++;
    }
    i++;
  };
  const push = (start, end) => found.push({ start, end, text: src.slice(start, end) });
  const scan = (until) => {
    let depth = 0;
    while (i < src.length) {
      const c = src[i];
      if (until && c === '{') depth++;
      if (until && c === '}') { if (depth === 0) return; depth--; }
      if (c === '"' || c === "'") { skipQuoted(c); continue; }
      if (lang === 'js' && c === '`') { skipTemplate(); continue; }
      const line = (c === '/' && src[i + 1] === '/') || (lang === 'php' && c === '#' && src[i + 1] !== '[');
      if (line) { const s = i; while (i < src.length && src[i] !== '\n') i++; push(s, i); continue; }
      if (c === '/' && src[i + 1] === '*') { const s = i; i = src.indexOf('*/', i + 2) + 2; push(s, i); continue; }
      if (lang === 'js' && c === '/' && regexAllowed()) {
        i++;
        let cls = false;
        while (i < src.length && src[i] !== '\n' && (cls || src[i] !== '/')) {
          if (src[i] === '\\') { i += 2; continue; }
          if (src[i] === '[') cls = true; else if (src[i] === ']') cls = false;
          i++;
        }
        i++;
        continue;
      }
      i++;
    }
  };
  scan(null);
  return found;
}

/** Describes why a comment breaks the documentation rule, or returns null when it complies. */
function violation(src, comment, lang) {
  if (!/^\/\*\*\s[^\n]*\s\*\/$/.test(comment.text)) return 'only single-line /** */ docblocks are allowed';
  const body = comment.text.slice(3, -2).trim();
  if (!body.endsWith('.')) return 'docblock must be one sentence ending with a period';
  if (BANNED.test(body)) return 'docblock must state the objective only';
  const next = src.slice(comment.end).split('\n').map((l) => l.trim()).find((l) => l.length) || '';
  const ok = lang === 'php' ? PHP_DECL.test(next) : JS_DECL.some((re) => re.test(next));
  return ok ? null : 'docblock must sit right above a function, class or method';
}

/** Collects rule violations for every file of a language under the given directories. */
function offenders(dirs, exts, lang) {
  const out = [];
  for (const f of filesUnder(dirs, exts)) {
    const src = fs.readFileSync(f, 'utf8');
    for (const c of commentsOf(src, lang)) {
      const why = violation(src, c, lang);
      if (why) out.push(`${path.relative(ROOT, f)}:${src.slice(0, c.start).split('\n').length} ${why}`);
    }
  }
  return out;
}

test('js files only carry function docblocks', () => {
  assert.deepEqual(offenders(['packages/core', 'test', 'skills'], ['.js', '.mjs', '.ts'], 'js'), []);
});

test('php files only carry docblocks', () => {
  assert.deepEqual(offenders(['packages/laravel/src', 'packages/laravel/config', 'packages/laravel/tests'], ['.php'], 'php'), []);
});

test('docblocks state an objective in one sentence', () => {
  const src = '/** Does a thing. TODO later. */\nfunction f() {}\n';
  assert.match(violation(src, commentsOf(src, 'js')[0], 'js'), /objective only/);
});
