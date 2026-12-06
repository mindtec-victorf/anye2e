'use strict';
const fs = require('fs');
const path = require('path');

const CSS = `body{font:14px/1.5 system-ui,sans-serif;margin:0;padding:24px;color:#1b1f24;background:#fff}h1{font-size:20px;margin:0 0 4px}h2{font-size:16px;margin:28px 0 8px}
.meta{color:#57606a}.pill{display:inline-block;padding:2px 10px;border-radius:999px;margin-right:6px;font-weight:600}.passed{background:#dafbe1;color:#1a7f37}.failed{background:#ffebe9;color:#cf222e}.skipped{background:#eaeef2;color:#57606a}.flaky{background:#fff8c5;color:#9a6700}
table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #d0d7de;vertical-align:top}pre{white-space:pre-wrap;margin:4px 0;color:#cf222e}img{max-width:420px;border:1px solid #d0d7de;margin:4px 8px 4px 0}
@media (prefers-color-scheme:dark){body{background:#0d1117;color:#e6edf3}.meta{color:#8b949e}th,td{border-color:#30363d}}`;

/** Escapes text for safe inclusion in HTML. */
function esc(v) {
  return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Reads a JSON file from the run directory, or returns null when it is absent. */
function readJson(runDir, name) {
  const f = path.join(runDir, name);
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
}

/** Counts the records of the run ledger per model. */
function ledgerVolume(runDir) {
  const f = path.join(runDir, 'ledger.jsonl');
  const counts = {};
  if (fs.existsSync(f)) for (const line of fs.readFileSync(f, 'utf8').split('\n').filter(Boolean)) { const m = JSON.parse(line).model; counts[m] = (counts[m] || 0) + 1; }
  return counts;
}

/** Renders the HTML table rows of the tests section. */
function testRows(tests) {
  return tests.map((t) => `<tr><td><span class="pill ${esc(t.status)}">${esc(t.status)}</span>${t.flaky ? `<span class="pill flaky" title="${esc((t.attempts || []).join(', '))}">flaky</span>` : ''}</td><td>${esc(t.spec)}</td><td>${esc(t.title)}${t.error ? `<pre>${esc(t.error)}</pre>` : ''}${(t.captures || []).map((c) => `<div><img src="${esc(c.path)}" alt="${esc(c.label)}"><div class="meta">${esc(c.label)}</div></div>`).join('')}</td><td>${esc(t.profile || '')}</td><td>${esc(t.durationMs)} ms</td></tr>`).join('');
}

/** Renders the performance section from the run summary. */
function perfSection(perf) {
  if (!perf) return '';
  const rows = Object.entries(perf.specs || {}).map(([spec, s]) => `<tr><td>${esc(spec)}</td><td>${esc(s.requests)}</td><td>${esc(s.p95TtfbMs)}</td><td>${esc(s.maxQueries)}</td><td>${esc(s.lcpMs)}</td><td>${esc(s.cls)}</td><td>${esc(s.inpMs)}</td></tr>`).join('');
  const notes = [...(perf.regressions || []).map((r) => `regression: ${r.spec} ${r.metric} ${r.baseline} → ${r.current}`), ...(perf.overBudget || []).map((b) => `over budget: ${b.spec} ${b.metric} ${b.current} > ${b.limit}`)];
  return `<h2>Performance</h2><table><tr><th>Spec</th><th>Requests</th><th>p95 TTFB ms</th><th>Max queries</th><th>LCP ms</th><th>CLS</th><th>INP ms</th></tr>${rows}</table>${notes.map((n) => `<p class="meta">${esc(n)}</p>`).join('')}`;
}

/** Renders the requirements section from the run matrix. */
function requirementsSection(matrix) {
  if (!matrix) return '';
  const rows = matrix.requirements.map((r) => `<tr><td>${esc(r.id)}</td><td>${esc(r.title)}</td><td><span class="pill ${r.e2e.status === 'passed' ? 'passed' : r.e2e.status === 'failed' ? 'failed' : 'skipped'}">${esc(r.e2e.status)}</span></td><td><span class="pill ${r.unit.status === 'passed' ? 'passed' : r.unit.status === 'failed' ? 'failed' : 'skipped'}">${esc(r.unit.status)}</span></td></tr>`).join('');
  return `<h2>Requirements</h2><table><tr><th>ID</th><th>Title</th><th>E2E</th><th>Unit</th></tr>${rows}</table>`;
}

/** Writes the self-contained HTML report of a run and returns its path. */
function writeReport(runDir) {
  const results = readJson(runDir, 'results.json') || {};
  const tests = results.tests || [];
  const count = (s) => tests.filter((t) => t.status === s).length;
  const run = results.run || {};
  const volume = Object.entries(ledgerVolume(runDir)).sort();
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AnyE2E run ${esc(run.id)}</title><style>${CSS}</style></head><body>
<h1>AnyE2E run ${esc(run.id)}</h1>
<p class="meta">event ${esc(run.event && run.event.name)}${run.event && run.event.target ? `:${esc(run.event.target)}` : ''} · policy ${esc(run.policy)} · mode ${esc(run.mode)} · ${esc((run.sha || '').slice(0, 7))}</p>
<p><span class="pill passed">${count('passed')} passed</span><span class="pill failed">${count('failed')} failed</span><span class="pill skipped">${count('skipped')} skipped</span>${tests.some((t) => t.flaky) ? `<span class="pill flaky">${tests.filter((t) => t.flaky).length} flaky</span>` : ''}</p>
<h2>Tests</h2><table><tr><th>Status</th><th>Spec</th><th>Test</th><th>Profile</th><th>Time</th></tr>${testRows(tests)}</table>
${perfSection(readJson(runDir, 'perf-summary.json'))}
${requirementsSection(readJson(runDir, 'requirements.json'))}
${volume.length ? `<h2>Data</h2><table><tr><th>Model</th><th>Records created</th></tr>${volume.map(([m, n]) => `<tr><td>${esc(m)}</td><td>${n}</td></tr>`).join('')}</table>` : ''}
</body></html>
`;
  const file = path.join(runDir, 'index.html');
  fs.writeFileSync(file, html);
  return file;
}

module.exports = { writeReport };
