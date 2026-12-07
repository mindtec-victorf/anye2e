'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { DependencyError } = require('./errors');

/** Returns the shell command that installs the project's dependencies from its lockfile: pnpm, yarn or npm. */
function installCommand(cwd) {
  if (fs.existsSync(path.join(cwd, 'pnpm-lock.yaml'))) return 'corepack enable && CI=1 pnpm install --frozen-lockfile';
  if (fs.existsSync(path.join(cwd, 'yarn.lock'))) return 'corepack enable && yarn install --frozen-lockfile';
  return 'npm ci';
}

/** Writes the working tree of the repository at `root`, uncommitted changes included and ignored files excluded, to the tar file `out`, through a temporary git index so line endings follow the repository's attributes. */
function packTree(root, out) {
  const git = (args, env = {}) => {
    const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', env: { ...process.env, ...env } });
    if (r.status !== 0) throw new Error(`git ${args[0]} failed: ${r.stderr.trim()}`);
    return r.stdout.trim();
  };
  const index = path.join(path.dirname(out), 'index');
  fs.copyFileSync(path.resolve(root, git(['rev-parse', '--git-path', 'index'])), index);
  git(['add', '-A'], { GIT_INDEX_FILE: index });
  git(['archive', '-o', out, git(['write-tree'], { GIT_INDEX_FILE: index })]);
}

/** Runs `anye2e run` with `argv` inside the official Playwright Linux image of the installed version, with `config.linux.cpus` CPUs and `config.linux.memory` of memory, on the working tree as it is. The run folder and `linux-install.log` land in the host's `config.outDir`. Needs Docker and a `playwrightConfig` that starts the app. Returns the exit code. */
function runInLinux(argv, config) {
  if (!config.playwrightConfig) {
    process.stderr.write('anye2e: --linux needs playwrightConfig: the app must start inside the container\n');
    return 2;
  }
  if (spawnSync('docker', ['version'], { stdio: 'ignore' }).status !== 0) throw new DependencyError('--linux needs Docker running');
  const root = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: config.cwd, encoding: 'utf8' }).stdout.trim();
  const version = require(require.resolve('@playwright/test/package.json', { paths: [config.cwd] })).version;
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'anye2e-linux-'));
  try {
    packTree(root, path.join(work, 'src.tar'));
    const sub = path.relative(root, config.cwd).split(path.sep).join('/') || '.';
    const outDir = path.resolve(config.cwd, config.outDir);
    fs.mkdirSync(outDir, { recursive: true });
    const target = `/w/${sub === '.' ? '' : `${sub}/`}${config.outDir}`;
    const quote = (a) => `'${a.replace(/'/g, `'\\''`)}'`;
    const script = [
      'set -e',
      'mkdir -p /w && cd /w && tar xf /io/src.tar',
      `${installCommand(root)} > ${quote(`${target}/linux-install.log`)} 2>&1`,
      `cd ${quote(sub)}`,
      `npx anye2e run ${argv.map(quote).join(' ')}`,
    ].join('\n');
    fs.writeFileSync(path.join(work, 'run.sh'), `${script}\n`);
    const r = spawnSync('docker', ['run', '--rm', `--cpus=${config.linux.cpus}`, `--memory=${config.linux.memory}`, '--ipc=host',
      '-v', `${work}:/io`, '-v', `${outDir}:${target}`, `mcr.microsoft.com/playwright:v${version}-noble`, 'bash', '/io/run.sh'],
    { stdio: 'inherit', env: { ...process.env, MSYS_NO_PATHCONV: '1' } });
    return r.status === null ? 1 : r.status;
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

module.exports = { runInLinux, installCommand, packTree };
