'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { flowOf, loadVoice } = require('../packages/core/src/guide/render');

test('flowOf makes a screen per capture and an arrow from the steps between two captures', () => {
  const sc = {
    id: 'creates-a-benefit', title: 'Creates a benefit',
    test: {
      captures: [{ label: 'list before', path: 'a.png' }, { label: 'form', path: 'b.png' }, { label: 'list after', path: 'c.png' }],
      steps: [
        { action: 'goto', path: '/benefits' },
        { action: 'capture' },
        { action: 'click', name: 'New benefit', css: 'a.new' },
        { action: 'capture' },
        { action: 'fill', name: 'Name', value: 'E2E_x' },
        { action: 'click', name: 'Save' },
        { action: 'capture' },
        { action: 'click', name: 'Back' },
      ],
    },
  };
  const f = flowOf(sc, loadVoice());
  assert.deepEqual(f.screens.map((s) => [s.id, s.label, s.path]), [['s1', 'list before', 'a.png'], ['s2', 'form', 'b.png'], ['s3', 'list after', 'c.png']]);
  assert.deepEqual(f.edges.map((e) => [e.from, e.to, e.selector]), [['s1', 's2', 'a.new'], ['s2', 's3', undefined]]);
  assert.match(f.edges[0].label, /New benefit/);
  assert.match(f.edges[1].label, /Name.*; .*Save/);
});
