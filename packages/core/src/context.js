'use strict';
const fs = require('fs');

let cached = null;

/** Reads the runtime context the runner writes for a run, located through ANYE2E_CONTEXT. */
function runtimeContext() {
  if (cached) return cached;
  const file = process.env.ANYE2E_CONTEXT;
  if (!file || !fs.existsSync(file)) throw new Error('AnyE2E runtime context not found; run the suite with "npx anye2e run"');
  cached = JSON.parse(fs.readFileSync(file, 'utf8'));
  return cached;
}

module.exports = { runtimeContext };
