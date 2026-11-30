'use strict';

/** Restores process.env in place to a snapshot taken with { ...process.env }, keeping its case-insensitive behaviour on Windows. */
function restoreEnv(saved) {
  for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
  Object.assign(process.env, saved);
}

module.exports = { restoreEnv };
