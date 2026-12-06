'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { project } = require('./support/project');

const BIN = path.join(__dirname, '../packages/core/bin/anye2e.js');
const cli = (dir, ...args) => spawnSync(process.execPath, [BIN, ...args], { cwd: dir, encoding: 'utf8' });

test('requirement add appends the requirement, keeps the file comments and lists the specs of the screen', () => {
  const { dir } = project({ 'e2e/requirements.yaml': '# rules of the benefits screen\nrequirements:\n  - id: T1-R1\n    title: Creates a benefit\n' });
  const res = cli(dir, 'requirement', 'add', '--id', 'C7-R1', '--title', 'The total: shown in bold', '--url', 'http://127.0.0.1:8000/benefits', '--json');
  assert.equal(res.status, 0, res.stderr);
  assert.deepEqual(JSON.parse(res.stdout.trim().split('\n').pop()).specs, ['e2e/specs/benefits.spec.ts']);
  const text = fs.readFileSync(path.join(dir, 'e2e/requirements.yaml'), 'utf8');
  assert.match(text, /# rules of the benefits screen/);
  assert.match(text, /id: C7-R1/);
  assert.match(text, /link: http:\/\/127\.0\.0\.1:8000\/benefits/);
  assert.equal(cli(dir, 'requirement', 'add', '--id', 'C7-R1', '--title', 'again').status, 2);
  assert.equal(cli(dir, 'requirement', 'add', '--id', 'C7-R2').status, 2);
});
