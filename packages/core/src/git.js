'use strict';
const { spawnSync } = require('child_process');
const { DependencyError } = require('./errors');

/** Runs a git command in a directory and returns its result. */
function git(cwd, args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (res.error && res.error.code === 'ENOENT') throw new DependencyError('git is required; install it and run AnyE2E inside a git repository');
  return res;
}

/** Tells whether a git reference resolves to a commit. */
function refExists(ref, cwd) {
  return git(cwd, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).status === 0;
}

/** Returns the full SHA of HEAD. */
function headSha(cwd) {
  return git(cwd, ['rev-parse', 'HEAD']).stdout.trim();
}

/** Tells whether the working tree has uncommitted changes. */
function isDirty(cwd) {
  return git(cwd, ['status', '--porcelain']).stdout.trim().length > 0;
}

/** Lists files changed since a base reference, including renames on both paths and uncommitted work. */
function changedFiles(base, cwd) {
  if (!refExists(base, cwd)) return { ok: false, reason: 'base-unavailable' };
  const files = new Set();
  const diff = git(cwd, ['diff', '--name-status', '-M', `${base}...HEAD`]);
  if (diff.status !== 0) return { ok: false, reason: 'base-unavailable' };
  for (const line of diff.stdout.split('\n').filter(Boolean)) line.split('\t').slice(1).forEach((p) => files.add(p));
  const status = git(cwd, ['status', '--porcelain=v1', '-uall']);
  for (const line of status.stdout.split('\n').filter(Boolean)) line.slice(3).split(' -> ').forEach((p) => files.add(p.replace(/^"|"$/g, '')));
  return { ok: true, files: [...files].sort() };
}

/** Lists the files git tracks under a directory. */
function trackedUnder(dir, cwd) {
  return git(cwd, ['ls-files', '--', dir]).stdout.split('\n').filter(Boolean);
}

module.exports = { changedFiles, headSha, refExists, isDirty, trackedUnder };
