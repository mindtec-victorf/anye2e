'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

/** Creates a temporary directory populated with the given files. */
function tmpDir(files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anye2e-'));
  for (const [rel, content] of Object.entries(files)) {
    const p = path.join(dir, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, content);
  }
  return dir;
}

module.exports = { tmpDir };
