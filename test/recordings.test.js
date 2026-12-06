'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { project } = require('./support/project');

const BIN = path.join(__dirname, '../packages/core/bin/anye2e.js');
const cli = (dir, ...args) => spawnSync(process.execPath, [BIN, ...args], { cwd: dir, encoding: 'utf8' });
const stale = (dir) => {
  const res = cli(dir, 'recordings', 'stale', '--dir', 'e2e/recordings', '--base', 'base', '--json');
  return { status: res.status, stale: JSON.parse(res.stdout.trim().split('\n').pop()).stale, stderr: res.stderr };
};

test('recordings stale lists the recorded specs a change reaches, until the change brings their recording', () => {
  const { dir, commit, git } = project({ 'e2e/recordings/benefits.json': '{}', 'e2e/recordings/reports.json': '{}' });
  assert.equal(cli(dir, 'map').status, 0);
  commit('map');
  git('tag', '-f', 'base');
  assert.deepEqual(stale(dir), { status: 0, stale: {}, stderr: '' });

  fs.appendFileSync(path.join(dir, 'app/Http/Controllers/ReportController.php'), '\n');
  assert.deepEqual(stale(dir).stale, { 'e2e/specs/reports.spec.ts': ['touches:app/Http/Controllers/ReportController.php'] });
  assert.equal(stale(dir).status, 1);

  fs.writeFileSync(path.join(dir, 'e2e/recordings/reports.json'), '{"again":true}');
  assert.deepEqual(stale(dir), { status: 0, stale: {}, stderr: '' });
});

test('recordings without a directory or subcommand is a usage error', () => {
  const { dir } = project();
  assert.equal(cli(dir, 'recordings', 'stale').status, 2);
  assert.equal(cli(dir, 'recordings', 'list', '--dir', 'x').status, 2);
});

test('recordings record runs the stale specs recording, then replaying, through the project Playwright', () => {
  const log = 'pw-calls.jsonl';
  const fakeCli = `require('fs').appendFileSync(${JSON.stringify(log)}, JSON.stringify({ args: process.argv.slice(2), record: process.env.ANYE2E_RECORD }) + '\\n');\n`;
  const { dir, commit, git } = project({
    'e2e/recordings/reports.json': '{}',
    'node_modules/@playwright/test/package.json': '{"name":"@playwright/test","version":"0.0.0","exports":{"./cli":"./cli.js"}}',
    'node_modules/@playwright/test/cli.js': fakeCli,
  });
  assert.equal(cli(dir, 'map').status, 0);
  commit('map');
  git('tag', '-f', 'base');
  assert.equal(cli(dir, 'recordings', 'record', '--dir', 'e2e/recordings', '--base', 'base').status, 0);
  assert.equal(fs.existsSync(path.join(dir, log)), false);

  fs.appendFileSync(path.join(dir, 'app/Http/Controllers/ReportController.php'), '\n');
  assert.equal(cli(dir, 'recordings', 'record', '--dir', 'e2e/recordings', '--base', 'base').status, 0);
  const calls = fs.readFileSync(path.join(dir, log), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(calls, [
    { args: ['test', 'e2e/specs/reports.spec.ts', '--reporter=line'], record: '1' },
    { args: ['test', 'e2e/specs/reports.spec.ts', '--reporter=line'], record: '' },
  ]);
});
