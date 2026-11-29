'use strict';
const fs = require('fs');
const path = require('path');

/** Tells whether a repository-relative POSIX path is an existing file inside one of the source directories. */
function inSources(rel, ctx) {
  if (!rel || rel.startsWith('..')) return false;
  if (!ctx.sources.some((s) => rel === s || rel.startsWith(`${s.replace(/\/$/, '')}/`))) return false;
  const abs = path.join(ctx.cwd, rel);
  return fs.existsSync(abs) && fs.statSync(abs).isFile();
}

/** Returns the first candidate that is an existing file inside the sources, or null. */
function firstExisting(candidates, ctx) {
  return candidates.map((c) => path.posix.normalize(c)).find((c) => inSources(c, ctx)) || null;
}

/** Reads a repository file as text. */
function read(rel, ctx) {
  return fs.readFileSync(path.join(ctx.cwd, rel), 'utf8');
}

/** Sorts and deduplicates a list of paths, dropping empty entries. */
function sortedUnique(list) {
  return [...new Set(list.filter(Boolean))].sort();
}

module.exports = { inSources, firstExisting, read, sortedUnique };
