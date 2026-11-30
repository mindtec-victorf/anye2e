'use strict';
const os = require('os');
const { spawnSync } = require('child_process');
const { DependencyError, AnyE2EError } = require('./errors');
const { commandFor } = require('./command');

/** Runs a gh command and returns its standard output, raising a dependency error when gh is missing. */
function gh(args, cwd) {
  const [file, argv, opts] = commandFor('gh', args);
  const res = spawnSync(file, argv, { cwd, encoding: 'utf8', ...opts });
  if (res.error && res.error.code === 'ENOENT') throw new DependencyError('the GitHub CLI (gh) is required for commit statuses; install it and run "gh auth login"');
  if (res.status !== 0) throw new AnyE2EError(`gh ${args.slice(0, 2).join(' ')} failed: ${(res.stderr || '').trim().split('\n').pop()}`, 1);
  return res.stdout;
}

/** Returns the owner/name of the GitHub repository of a directory. */
function repoOf(cwd) {
  return JSON.parse(gh(['repo', 'view', '--json', 'nameWithOwner'], cwd)).nameWithOwner;
}

/** Builds the status description that records the result, who ran it, where and with which version. */
function describeRun({ passed, total, who, host, version }) {
  const text = `${passed}/${total} passed · by ${who} · ${host} · anye2e ${version}`;
  return text.length <= 140 ? text : `${text.slice(0, 139)}…`;
}

/** Publishes a commit status for a SHA on the repository's GitHub remote. */
function publishStatus({ sha, state, description, targetUrl, context, cwd }) {
  const args = ['api', `repos/${repoOf(cwd)}/statuses/${sha}`, '-f', `state=${state}`, '-f', `context=${context}`, '-f', `description=${description}`];
  if (targetUrl) args.push('-f', `target_url=${targetUrl}`);
  gh(args, cwd);
}

/** Reads the latest status of a context on a SHA and tells whether it is a success. */
function verifyStatus({ sha, context, cwd }) {
  const combined = JSON.parse(gh(['api', `repos/${repoOf(cwd)}/commits/${sha}/status`], cwd));
  const found = (combined.statuses || []).find((s) => s.context === context);
  return { ok: !!found && found.state === 'success', state: found ? found.state : null, description: found ? found.description || null : null };
}

/** Returns the name used to record who ran the suite. */
function runner(cwd) {
  const name = spawnSync('git', ['config', 'user.name'], { cwd, encoding: 'utf8' }).stdout.trim();
  return name || os.userInfo().username;
}

module.exports = { publishStatus, verifyStatus, describeRun, runner };
