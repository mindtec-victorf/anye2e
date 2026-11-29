'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { tmpDir } = require('./support/tmp');
const { changedFiles, headSha, refExists } = require('../packages/core/src/git');

/** Creates a git repository with one commit containing the given files. */
function repo(files) {
  const dir = tmpDir(files);
  const git = (...a) => execFileSync('git', a, { cwd: dir, stdio: 'pipe' });
  git('init', '-q', '-b', 'master');
  git('-c', 'user.email=t@t', '-c', 'user.name=t', 'add', '-A');
  git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'base');
  git('tag', 'base');
  return { dir, git, commit: () => { git('add', '-A'); git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'change'); } };
}

test('lists modified files against base', () => {
  const r = repo({ 'app/A.php': 'a', 'app/B.php': 'b' });
  fs.writeFileSync(path.join(r.dir, 'app/A.php'), 'a2');
  r.commit();
  assert.deepEqual(changedFiles('base', r.dir), { ok: true, files: ['app/A.php'] });
});

test('includes uncommitted and untracked changes', () => {
  const r = repo({ 'app/A.php': 'a' });
  fs.writeFileSync(path.join(r.dir, 'app/A.php'), 'a2');
  fs.writeFileSync(path.join(r.dir, 'app/New.php'), 'n');
  assert.deepEqual(changedFiles('base', r.dir).files, ['app/A.php', 'app/New.php']);
});

test('reports old and new path on rename', () => {
  const r = repo({ 'app/Old.php': 'same content that is long enough to be detected as a rename\n'.repeat(5) });
  r.git('mv', 'app/Old.php', 'app/New.php');
  r.commit();
  assert.deepEqual(changedFiles('base', r.dir).files, ['app/New.php', 'app/Old.php']);
});

test('includes deleted file', () => {
  const r = repo({ 'app/A.php': 'a', 'app/B.php': 'b' });
  fs.rmSync(path.join(r.dir, 'app/B.php'));
  r.commit();
  assert.deepEqual(changedFiles('base', r.dir).files, ['app/B.php']);
});

test('returns base-unavailable for unknown ref', () => {
  const r = repo({ 'a.txt': 'a' });
  assert.deepEqual(changedFiles('origin/nope', r.dir), { ok: false, reason: 'base-unavailable' });
});

test('headSha and refExists', () => {
  const r = repo({ 'a.txt': 'a' });
  assert.match(headSha(r.dir), /^[0-9a-f]{40}$/);
  assert.equal(refExists('base', r.dir), true);
  assert.equal(refExists('origin/master', r.dir), false);
});
