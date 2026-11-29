'use strict';
const fs = require('fs');
const path = require('path');
const { slug } = require('./reporter');

const METRICS = { ttfb: 'p95TtfbMs', lcp: 'lcpMs', cls: 'cls', inp: 'inpMs', queries: 'maxQueries' };

/** Returns the 95th percentile of a list of numbers, or null for an empty list. */
function p95(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)];
}

/** Returns the largest number of a list, or null when it has none. */
function max(values) {
  const nums = values.filter((v) => typeof v === 'number');
  return nums.length ? Math.max(...nums) : null;
}

/** Reads the query count a request reports in its Server-Timing "db" entry. */
function queriesOf(request) {
  const db = (request.serverTiming || []).find((e) => e.name === 'db');
  const m = db && /queries=(\d+)/.exec(db.desc || '');
  return m ? Number(m[1]) : null;
}

/** Summarizes the requests and pages of one spec into its performance metrics. */
function summarize(specPerf) {
  const requests = specPerf.tests.flatMap((t) => t.requests || []);
  const pages = specPerf.tests.flatMap((t) => t.pages || []);
  return {
    requests: requests.length,
    p95TtfbMs: p95(requests.map((r) => r.ttfbMs).filter((v) => typeof v === 'number')),
    maxQueries: max(requests.map(queriesOf)),
    lcpMs: max(pages.map((p) => p.lcpMs)),
    cls: max(pages.map((p) => p.cls)),
    inpMs: max(pages.map((p) => p.inpMs)),
  };
}

/** Lists the metrics of a summary that got worse than the baseline by more than the threshold. */
function regressionsOf(spec, current, baseline, threshold) {
  if (!baseline) return [];
  return Object.values(METRICS).filter((m) => {
    const b = baseline[m];
    const c = current[m];
    if (typeof c !== 'number' || typeof b !== 'number') return false;
    return b === 0 ? c > 0 && m === 'maxQueries' : (c - b) / b > threshold;
  }).map((metric) => ({ spec, metric, baseline: baseline[metric], current: current[metric] }));
}

/** Lists the budget limits a summary exceeds. */
function budgetHits(spec, current, budgets) {
  return Object.entries(budgets || {}).filter(([k, limit]) => METRICS[k] && typeof current[METRICS[k]] === 'number' && current[METRICS[k]] > limit)
    .map(([metric, limit]) => ({ spec, metric, limit, current: current[METRICS[metric]] }));
}

/** Evaluates the performance of a run against budgets and the local baseline, updating the baseline unless a spec regressed. */
function evaluatePerf({ runDir, config, baselineDir }) {
  const perfDir = path.join(runDir, 'perf');
  const files = fs.existsSync(perfDir) ? fs.readdirSync(perfDir).filter((f) => f.endsWith('.json')) : [];
  const specs = {};
  const regressions = [];
  const overBudget = [];
  fs.mkdirSync(path.join(baselineDir, 'pending'), { recursive: true });
  for (const f of files) {
    const data = JSON.parse(fs.readFileSync(path.join(perfDir, f), 'utf8'));
    const current = summarize(data);
    specs[data.spec] = current;
    const name = `${slug(data.spec)}.json`;
    const baseFile = path.join(baselineDir, name);
    const baseline = fs.existsSync(baseFile) ? JSON.parse(fs.readFileSync(baseFile, 'utf8')) : null;
    const found = regressionsOf(data.spec, current, baseline, config.perf.regressionThreshold);
    regressions.push(...found);
    overBudget.push(...budgetHits(data.spec, current, config.perf.budgets));
    fs.writeFileSync(found.length ? path.join(baselineDir, 'pending', name) : baseFile, JSON.stringify(current, null, 2));
  }
  const summary = { schema: 'anye2e.perf/1', specs, regressions, overBudget };
  fs.writeFileSync(path.join(runDir, 'perf-summary.json'), JSON.stringify(summary, null, 2));
  return summary;
}

/** Promotes pending baselines, for every spec or for one spec, and returns the accepted names. */
function acceptBaseline({ baselineDir, spec }) {
  const pending = path.join(baselineDir, 'pending');
  if (!fs.existsSync(pending)) return [];
  const wanted = spec ? `${slug(spec)}.json` : null;
  const accepted = [];
  for (const f of fs.readdirSync(pending).filter((x) => x.endsWith('.json') && (!wanted || x === wanted))) {
    fs.renameSync(path.join(pending, f), path.join(baselineDir, f));
    accepted.push(f.replace(/\.json$/, ''));
  }
  return accepted.sort();
}

module.exports = { evaluatePerf, acceptBaseline, summarize, METRICS };
