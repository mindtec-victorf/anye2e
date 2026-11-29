'use strict';
const fs = require('fs');
const path = require('path');
const YAML = require('yaml');
const { ConfigError } = require('./errors');

const ID = /^[A-Za-z0-9][A-Za-z0-9._-]*-[A-Za-z0-9._-]+$/;

/** Loads and validates the requirements file, returning an empty list when it does not exist. */
function loadRequirements(file) {
  if (!file || !fs.existsSync(file)) return [];
  let doc;
  try {
    doc = YAML.parse(fs.readFileSync(file, 'utf8')) || {};
  } catch (e) {
    const line = e.linePos && e.linePos[0] ? ` at line ${e.linePos[0].line}` : '';
    throw new ConfigError(`${path.relative(process.cwd(), file) || file}: invalid YAML${line} (${e.message.split('\n')[0]}); quote titles that contain quotes or colons`);
  }
  const list = doc.requirements || [];
  const seen = new Set();
  return list.map((r) => {
    if (!r || !ID.test(String(r.id))) throw new ConfigError(`requirement id ${JSON.stringify(r && r.id)} must follow <ref>-<rule>, e.g. 4146932-R1`);
    if (seen.has(r.id)) throw new ConfigError(`duplicate requirement id ${r.id}`);
    seen.add(r.id);
    return { id: String(r.id), title: r.title || '', files: r.files || [], status: r.status || 'active', link: r.link || null };
  });
}

/** Decodes the XML entities of an attribute value. */
function decode(s) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}

/** Reads the test cases of a JUnit XML file with their status and properties. */
function readJunit(file) {
  if (!file || !fs.existsSync(file)) return [];
  const xml = fs.readFileSync(file, 'utf8');
  const out = [];
  for (const m of xml.matchAll(/<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g)) {
    const attr = (n) => { const a = new RegExp(`\\b${n}="([^"]*)"`).exec(m[1]); return a ? decode(a[1]) : ''; };
    const body = m[3] || '';
    const status = /<(failure|error)\b/.test(body) ? 'failed' : /<skipped\b/.test(body) ? 'skipped' : 'passed';
    const props = [...body.matchAll(/<property\b[^>]*name="([^"]*)"[^>]*value="([^"]*)"/g)].map((p) => `${decode(p[1])}=${decode(p[2])}`);
    out.push({ name: attr('name'), classname: attr('classname'), status, text: [attr('name'), attr('classname'), ...props].join(' ') });
  }
  return out;
}

/** Tells whether a JUnit test case references a requirement id by tag, bracket or underscore form. */
function references(testcase, id) {
  const underscored = id.replace(/[-.]/g, '_');
  return testcase.text.includes(`@${id}`) || testcase.text.includes(`[${id}]`) || new RegExp(`(^|[^A-Za-z0-9])${underscored}([^A-Za-z0-9]|$)`).test(testcase.text);
}

/** Aggregates the status of the test cases that cover a requirement. */
function statusOf(cases) {
  if (cases.some((c) => c.status === 'failed')) return 'failed';
  if (cases.some((c) => c.status === 'passed')) return 'passed';
  return 'skipped';
}

/** Builds the requirement matrix from the requirements, the E2E JUnit report and the unit JUnit reports. */
function buildMatrix({ requirements, e2eJunit, unitJunits, specs, selection }) {
  const e2e = readJunit(e2eJunit);
  const unitReports = unitJunits.filter((f) => fs.existsSync(f));
  const unit = unitReports.flatMap(readJunit);
  const rows = requirements.filter((r) => r.status !== 'retired').map((r) => {
    const e = e2e.filter((c) => references(c, r.id));
    const u = unit.filter((c) => references(c, r.id));
    const tagged = specs.some((s) => s.tags.includes(r.id));
    const e2eStatus = e.length ? statusOf(e) : tagged ? (selection.all ? 'missing' : 'not-run') : 'missing';
    const unitStatus = !unitReports.length ? 'not-run' : u.length ? statusOf(u) : 'missing';
    return {
      id: r.id, title: r.title, link: r.link,
      e2e: { status: e2eStatus, tests: e.map((c) => c.name) },
      unit: { status: unitStatus, tests: u.map((c) => `${c.classname}::${c.name}`) },
    };
  });
  return { schema: 'anye2e.requirements/1', requirements: rows, gateFailures: rows.filter((r) => ['missing', 'failed'].includes(r.e2e.status)).map((r) => r.id) };
}

module.exports = { loadRequirements, readJunit, buildMatrix };
