'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { COMMANDS } = require('../packages/core/src/cli');

const ROOT = path.join(__dirname, '..');
const SKILL = fs.readFileSync(path.join(ROOT, 'skills/e2e/SKILL.md'), 'utf8');

/** Reads every Markdown file of the docs and skill directories. */
function allDocs() {
  const out = [];
  for (const dir of ['docs', 'skills/e2e', 'skills/e2e/references']) {
    const abs = path.join(ROOT, dir);
    for (const f of fs.readdirSync(abs).filter((x) => x.endsWith('.md'))) out.push(fs.readFileSync(path.join(abs, f), 'utf8'));
  }
  return out.join('\n');
}

test('skill frontmatter has name e2e and a description', () => {
  const fm = /^---\n([\s\S]*?)\n---/.exec(SKILL)[1];
  assert.match(fm, /^name: e2e$/m);
  assert.match(fm, /^description: .{80,}/m);
});

test('skill stays under 200 lines', () => {
  assert.ok(SKILL.split('\n').length <= 200);
});

test('every npx anye2e command mentioned in the docs exists in the CLI', () => {
  const used = new Set([...allDocs().matchAll(/npx anye2e ([a-z]+)/g)].map((m) => m[1]));
  assert.ok(used.size >= 6);
  for (const c of used) assert.ok(COMMANDS[c], `unknown command in docs: ${c}`);
});

test('docs mention every schema id', () => {
  const docs = allDocs();
  for (const id of ['anye2e.map/1', 'anye2e.results/1', 'anye2e.perf/1', 'anye2e.requirements/1', 'anysso.login/1']) assert.ok(docs.includes(id), id);
});

test('references linked from the skill exist', () => {
  for (const m of SKILL.matchAll(/\]\((references\/[^)]+)\)/g)) assert.ok(fs.existsSync(path.join(ROOT, 'skills/e2e', m[1])), m[1]);
});
