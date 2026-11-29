'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { discoverSpecs } = require('../packages/core/src/specs');
const { blankNonCode } = require('../packages/core/src/imports/scan');

const FIX = path.join(__dirname, 'fixtures');

/** Finds one discovered spec by its file name. */
function spec(name) {
  return discoverSpecs(FIX, 'specs').find((s) => s.file === `specs/${name}`);
}

test('extracts literal route names', () => {
  assert.deepEqual(spec('benefits.spec.ts').routes, ['benefits.edit', 'benefits.index']);
  assert.equal(spec('benefits.spec.ts').dynamic, false);
});

test('marks dynamic visit', () => {
  assert.equal(spec('dynamic.spec.ts').dynamic, true);
  assert.deepEqual(spec('dynamic.spec.ts').routes, []);
});

test('ignores visit inside comments and strings', () => {
  assert.deepEqual(spec('commented.spec.ts').routes, ['reports.index']);
});

test('extracts tags from titles', () => {
  assert.deepEqual(spec('benefits.spec.ts').tags, ['4146932-R1', '4146932-R2']);
});

test('lists specs sorted with posix paths', () => {
  assert.deepEqual(discoverSpecs(FIX, 'specs').map((s) => s.file), ['specs/benefits.spec.ts', 'specs/commented.spec.ts', 'specs/dynamic.spec.ts']);
});

test('blankNonCode keeps offsets and newlines', () => {
  const src = "a('x'); // c\n/* d */ b";
  const out = blankNonCode(src, 'js');
  assert.equal(out.length, src.length);
  assert.equal(out, "a(   );     \n        b");
});

test('blankNonCode handles php and python comments', () => {
  assert.equal(blankNonCode("<?php # c\n$a = 'x';", 'php'), "<?php    \n$a =    ;");
  assert.equal(blankNonCode("import a  # c\ns = '''x\ny'''", 'python'), "import a     \ns =     \n    ");
});
