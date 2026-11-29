'use strict';

/** Finds the end offset of a quoted string that starts at the given offset. */
function endOfQuoted(src, i, quote) {
  let k = i + quote.length;
  while (k < src.length) {
    if (src[k] === '\\') { k += 2; continue; }
    if (src.startsWith(quote, k)) return k + quote.length;
    if (quote.length === 1 && quote !== '`' && src[k] === '\n') return k;
    k++;
  }
  return src.length;
}

/** Tells whether a slash at the given offset starts a JavaScript regular expression literal. */
function regexStarts(src, i) {
  let k = i - 1;
  while (k >= 0 && /\s/.test(src[k])) k--;
  return k < 0 || /[=(,:;!&|?{}[\]+\-*%<>~^]/.test(src[k]) || /\b(return|typeof|case|in|of)$/.test(src.slice(Math.max(0, k - 6), k + 1));
}

/** Finds the end offset of a JavaScript regular expression literal. */
function endOfRegex(src, i) {
  let k = i + 1;
  let cls = false;
  while (k < src.length && src[k] !== '\n' && (cls || src[k] !== '/')) {
    if (src[k] === '\\') { k += 2; continue; }
    if (src[k] === '[') cls = true; else if (src[k] === ']') cls = false;
    k++;
  }
  return k + 1;
}

/** Finds the end offset of a PHP heredoc or nowdoc that starts at the given offset. */
function endOfHeredoc(src, i) {
  const m = /^<<<\s*(['"]?)([A-Za-z_]\w*)\1/.exec(src.slice(i));
  if (!m) return null;
  const close = new RegExp(`\\n[ \\t]*${m[2]}\\b`, 'g');
  close.lastIndex = i + m[0].length;
  const found = close.exec(src);
  return found ? found.index + found[0].length : src.length;
}

/** Lists the string and comment ranges of a JavaScript, PHP or Python source. */
function rangesOf(src, lang) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const two = src.slice(i, i + 2);
    let end = null;
    let kind = 'comment';
    if (two === '/*' && lang !== 'python') end = src.indexOf('*/', i + 2) < 0 ? src.length : src.indexOf('*/', i + 2) + 2;
    else if ((two === '//' && lang !== 'python') || (c === '#' && lang !== 'js' && src[i + 1] !== '[')) {
      end = src.indexOf('\n', i) < 0 ? src.length : src.indexOf('\n', i);
    } else if (lang === 'php' && src.startsWith('<<<', i)) {
      end = endOfHeredoc(src, i);
      kind = 'string';
    } else if (c === '"' || c === "'" || (c === '`' && lang === 'js')) {
      const triple = lang === 'python' && src.startsWith(c.repeat(3), i) ? c.repeat(3) : c;
      end = endOfQuoted(src, i, triple);
      kind = 'string';
    } else if (c === '/' && lang === 'js' && regexStarts(src, i)) {
      end = endOfRegex(src, i);
      kind = 'string';
    }
    if (end === null) { i++; continue; }
    out.push({ start: i, end, kind });
    i = end;
  }
  return out;
}

/** Replaces strings and comments with spaces, keeping offsets and line breaks; strings stay when keepStrings is set. */
function blankNonCode(src, lang, { keepStrings = false } = {}) {
  const chars = src.split('');
  for (const r of rangesOf(src, lang)) {
    if (keepStrings && r.kind === 'string') continue;
    for (let k = r.start; k < r.end; k++) if (chars[k] !== '\n' && chars[k] !== '\r') chars[k] = ' ';
  }
  return chars.join('');
}

/** Reads a plain string literal at an offset, returning its value and end, or null when there is none. */
function literalAt(src, i) {
  const q = src[i];
  if (q !== '"' && q !== "'" && q !== '`') return null;
  const end = endOfQuoted(src, i, q);
  const raw = src.slice(i + 1, end - 1);
  if (q === '`' && raw.includes('${')) return null;
  return { value: raw.replace(/\\(.)/g, '$1'), end };
}

module.exports = { rangesOf, blankNonCode, literalAt };
