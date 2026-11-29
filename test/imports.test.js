'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const php = require('../packages/core/src/imports/php');
const js = require('../packages/core/src/imports/js');
const python = require('../packages/core/src/imports/python');
const { dependencyClosure } = require('../packages/core/src/imports');

const FIX = path.join(__dirname, 'fixtures/imports');
const ctx = (stack, sources) => ({ cwd: path.join(FIX, stack), sources });

test('php resolves use statements via psr-4', () => {
  const deps = php.dependenciesOf('app/Http/Controllers/BenefitController.php', ctx('php', ['app', 'resources']));
  assert.ok(deps.includes('app/Models/Benefit.php'));
  assert.ok(deps.includes('app/Support/Helper.php'));
  assert.ok(deps.includes('app/Http/Controllers/Controller.php'));
});

test('php resolves grouped use with aliases', () => {
  const deps = php.dependenciesOf('app/Http/Controllers/BenefitController.php', ctx('php', ['app', 'resources']));
  assert.ok(deps.includes('app/Services/GracePeriod.php'));
  assert.ok(deps.includes('app/Services/Calculator.php'));
});

test('php resolves view names to blade files', () => {
  const deps = php.dependenciesOf('app/Http/Controllers/BenefitController.php', ctx('php', ['app', 'resources']));
  assert.ok(deps.includes('resources/views/benefits/index.blade.php'));
  assert.ok(!deps.some((d) => d.includes('not/a/view')));
});

test('blade resolves extends, include and components', () => {
  const deps = php.dependenciesOf('resources/views/benefits/index.blade.php', ctx('php', ['app', 'resources']));
  assert.deepEqual(deps, ['resources/views/benefits/_form.blade.php', 'resources/views/components/forms/input.blade.php', 'resources/views/layouts/app.blade.php']);
});

test('js resolves relative imports with extensions and index', () => {
  const deps = js.dependenciesOf('src/pages/index.ts', ctx('js', ['src']));
  assert.deepEqual(deps, ['src/components/index.tsx', 'src/pages/lazy.vue', 'src/pages/legacy.cjs', 'src/pages/reexp.js', 'src/pages/util.ts']);
});

test('python resolves from-imports, packages and relative imports', () => {
  const deps = python.dependenciesOf('app/views.py', ctx('python', ['app']));
  assert.deepEqual(deps, ['app/__init__.py', 'app/forms.py', 'app/helpers.py', 'app/models.py', 'app/services/__init__.py', 'app/services/calc.py']);
});

test('closure follows transitively and stops at sources boundary', () => {
  const deps = dependencyClosure('app/Http/Controllers/BenefitController.php', ctx('php', ['app', 'resources']));
  assert.ok(deps.includes('app/Http/Controllers/BenefitController.php'));
  assert.ok(deps.includes('resources/views/layouts/app.blade.php'));
  assert.ok(!deps.includes('lib/Outside.php'));
  assert.ok(!deps.includes('app/Support/Unused.php'));
});

test('closure tolerates cycles', () => {
  const deps = dependencyClosure('app/Models/Benefit.php', ctx('php', ['app']));
  assert.deepEqual(deps, ['app/Models/Benefit.php', 'app/Services/GracePeriod.php']);
});

test('closure keeps an entry outside the sources', () => {
  assert.deepEqual(dependencyClosure('lib/Outside.php', ctx('php', ['app'])), ['lib/Outside.php']);
});
