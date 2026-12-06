'use strict';
const fs = require('fs');
const path = require('path');

const VOICE = path.join(__dirname, 'voice-en.json');
const TAG = /\s*@[A-Za-z0-9][A-Za-z0-9._-]*/g;
const ACTIONS = ['click', 'fill', 'select', 'check', 'upload', 'press', 'hover', 'goto'];

const CSS = `:root{--ug-font:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;--ug-ink:#1f3a5f;--ug-text:#26303a;--ug-muted:#5f6b7a;--ug-soft:#f4f6f8;--ug-line:#e2e6ea;--ug-accent:#2f80ed;--ug-accent-strong:#1d63c9;--ug-badge-bg:#1d63c9;--ug-badge-fg:#fff;--ug-hero-bg:#1f3a5f}
*{box-sizing:border-box}body{margin:0;font:15px/1.6 var(--ug-font);color:var(--ug-text);background:#fff}
.cover{background:var(--ug-hero-bg);color:#fff;padding:64px 48px}.cover h1{margin:0 0 8px;font-size:34px;line-height:1.15}.cover p{margin:0;opacity:.9}.cover img{height:40px;margin-bottom:24px}
main{max-width:860px;margin:0 auto;padding:32px 24px 64px}h2{color:var(--ug-ink);font-size:22px;margin:40px 0 8px}
.toc a{display:block;padding:6px 10px;margin:0 0 4px;background:var(--ug-soft);border-radius:8px;color:var(--ug-text);text-decoration:none}
.chips span{display:inline-block;padding:2px 10px;margin:0 6px 6px 0;border-radius:999px;background:var(--ug-soft);color:var(--ug-ink);font-size:13px}
ol.steps{list-style:none;margin:12px 0;padding:0}ol.steps li{display:grid;grid-template-columns:30px 1fr;gap:10px;padding:5px 0}
.n{width:24px;height:24px;border-radius:50%;background:var(--ug-badge-bg);color:var(--ug-badge-fg);font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center}
figure{margin:12px 0 18px;padding:8px;background:var(--ug-soft);border-radius:10px}figure img{display:block;width:100%;border-radius:6px;border:1px solid var(--ug-line)}figcaption{color:var(--ug-muted);font-size:13px;margin-top:6px}
.expected{padding:12px 16px;border-radius:10px;background:color-mix(in srgb,var(--ug-accent) 12%,transparent);margin:12px 0 0}.expected b{color:var(--ug-ink)}
section.scenario{break-before:page}@page{size:A4;margin:14mm}@media print{.cover{break-after:page}figure img{max-height:120mm;width:auto;max-width:100%}}`;

/** Escapes text for HTML. */
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Escapes text and renders **bold**. */
function inline(s) {
  return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
}

/** Loads a voice file over the neutral English voice, so a voice only lists what it changes. */
function loadVoice(file) {
  const base = JSON.parse(fs.readFileSync(VOICE, 'utf8'));
  if (!file) return base;
  const own = JSON.parse(fs.readFileSync(file, 'utf8'));
  return { ...base, ...own, templates: { ...base.templates, ...own.templates }, labels: { ...base.labels, ...own.labels } };
}

/** Writes the sentence of one recorded step from the voice, keeping the label in the screen's language. */
function stepText(step, voice) {
  const tpl = voice.templates[step.action] || '{label}';
  const label = step.name || step.css || '';
  const secret = String(step.value ?? '').startsWith('env:');
  const value = step.value != null && step.value !== '' && !secret && !['goto', 'press'].includes(step.action) ? voice.value.split('{value}').join(step.value) : voice.no_value;
  return tpl.split('{label}').join(step.action === 'press' ? step.value : label).split('{value}').join(value);
}

/** Returns a test title without its requirement tags. */
function cleanTitle(title) {
  return title.replace(TAG, '').replace(/\s+›\s+$/, '').trim();
}

/** Turns a title into an id made of lowercase letters, digits and dashes. */
function slug(s) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'scenario';
}

/** Builds the scenarios of the guide from the passed tests that recorded steps. */
function scenarios(results, requirements) {
  const byId = new Map(requirements.map((r) => [r.id, r]));
  const used = new Set();
  return results.tests.filter((t) => t.status === 'passed' && Array.isArray(t.steps)).map((t) => {
    const title = cleanTitle(t.title);
    let id = slug(title);
    while (used.has(id)) id += '-2';
    used.add(id);
    const reqs = t.tags.map((tag) => byId.get(tag)).filter(Boolean);
    return { id, title, test: t, reqs, expected: reqs.map((r) => r.title).filter(Boolean).join('; ') };
  });
}

/** Renders the steps of a scenario with each capture placed where the test took it, images embedded. */
function scenarioBody(sc, runDir, voice) {
  const caps = [...(sc.test.captures || [])];
  const out = [];
  let list = [];
  const flush = () => { if (list.length) out.push(`<ol class="steps">${list.join('')}</ol>`); list = []; };
  let n = 0;
  for (const s of sc.test.steps) {
    if (s.action === 'capture') {
      const c = caps.shift();
      if (!c) continue;
      flush();
      const data = fs.readFileSync(path.join(runDir, c.path)).toString('base64');
      out.push(`<figure><img src="data:image/png;base64,${data}" alt="${esc(c.label)}"><figcaption>${esc(c.label)}</figcaption></figure>`);
    } else if (ACTIONS.includes(s.action)) {
      n++;
      list.push(`<li><span class="n">${n}</span><span>${inline(stepText(s, voice))}</span></li>`);
    }
  }
  flush();
  return out.join('');
}

const MIME = { '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };

/** Replaces the relative url() references of a theme stylesheet with data URIs, so the guide stays one file. */
function inlineUrls(css, dir) {
  return css.replace(/url\(\s*["']?([^"')]+)["']?\s*\)/g, (m, ref) => {
    if (/^(data:|https?:|#)/.test(ref)) return m;
    const file = path.resolve(dir, ref);
    if (!file.startsWith(path.resolve(dir) + path.sep) || !fs.existsSync(file)) return m;
    return `url("data:${MIME[path.extname(file).toLowerCase()] || 'application/octet-stream'};base64,${fs.readFileSync(file).toString('base64')}")`;
  });
}

/** Builds the self-contained HTML test guide: cover, contents and one section per scenario. */
function guideHtml({ results, requirements, runDir, voice, title, theme }) {
  const L = voice.labels;
  const list = scenarios(results, requirements);
  const run = results.run || {};
  const themeCss = theme && fs.existsSync(path.join(theme, 'theme.css')) ? inlineUrls(fs.readFileSync(path.join(theme, 'theme.css'), 'utf8'), theme) : '';
  const logoFile = theme && ['logo.svg', 'logo.png'].map((f) => path.join(theme, f)).find((f) => fs.existsSync(f));
  const logo = logoFile ? `<img src="data:${logoFile.endsWith('.svg') ? 'image/svg+xml' : 'image/png'};base64,${fs.readFileSync(logoFile).toString('base64')}" alt="">` : '';
  const date = (run.finishedAt || new Date().toISOString()).slice(0, 10);
  const body = list.map((sc) => `<section class="scenario" id="${sc.id}"><h2>${esc(sc.title)}</h2>
<div class="chips">${sc.reqs.map((r) => `<span>${esc(r.id)}</span>`).join('')}${sc.test.profile ? `<span>${esc(L.profile)}: ${esc(sc.test.profile)}</span>` : ''}</div>
${scenarioBody(sc, runDir, voice)}
${sc.expected ? `<div class="expected"><b>${esc(L.expected)}:</b> ${inline(sc.expected)}</div>` : ''}</section>`).join('\n');
  const html = `<!doctype html>
<html lang="${esc(voice.locale)}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title || L.title)}</title><style>${CSS}\n${themeCss}</style></head>
<body>
<header class="cover">${logo}<h1>${esc(title || L.title)}</h1><p>${esc(L.title)} · ${esc(L.run)} ${esc(date)}${run.sha ? ` · ${esc(String(run.sha).slice(0, 7))}` : ''}</p></header>
<main>
<nav class="toc"><h2>${esc(L.contents)}</h2>${list.map((sc) => `<a href="#${sc.id}">${esc(sc.title)}</a>`).join('')}</nav>
${body}
</main>
</body>
</html>
`;
  return { html, scenarios: list };
}

/** Converts a scenario into an anyguide.steps/1 document: the first visit is the start, captures are dropped. */
function anyguideSteps(sc) {
  const steps = sc.test.steps.filter((s) => ACTIONS.includes(s.action));
  const start = steps[0] && steps[0].action === 'goto' ? steps.shift().path : '/';
  return {
    schema: 'anyguide.steps/1', id: sc.id, title: sc.title, start,
    steps: steps.map((s) => ({ action: s.action, target: s.name ? { name: s.name } : { css: s.css || '' }, ...(s.action === 'goto' ? { value: s.path } : s.value != null ? { value: s.value } : {}) })),
    ...(sc.expected ? { result: sc.expected } : {}),
  };
}

/** Turns a scenario into a flow: each capture is a screen (`s1`, `s2`...) with its label and image path, and the steps between two captures are the arrow from the first to the second, labelled with their sentences and leaving from the CSS selector of the last step that has one. Steps before the first capture and after the last are left out. */
function flowOf(sc, voice) {
  const caps = [...(sc.test.captures || [])];
  const screens = [];
  const edges = [];
  let pending = [];
  for (const s of sc.test.steps) {
    if (s.action === 'capture') {
      const c = caps.shift();
      if (!c) continue;
      const id = `s${screens.length + 1}`;
      if (screens.length && pending.length) {
        const css = pending.filter((p) => p.css).map((p) => p.css).pop();
        edges.push({ from: screens.at(-1).id, to: id, label: pending.map((p) => stepText(p, voice).replace(/\*\*/g, '')).join('; '), ...(css ? { selector: css } : {}) });
      }
      screens.push({ id, label: c.label, path: c.path });
      pending = [];
    } else if (ACTIONS.includes(s.action)) pending.push(s);
  }
  return { id: sc.id, title: sc.title, screens, edges };
}

module.exports = { guideHtml, anyguideSteps, flowOf, scenarios, loadVoice, stepText, cleanTitle, slug };
