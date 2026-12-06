'use strict';

/** Runs in the page: blurs elements that carry personal data, the given selectors and the signed-in user, except values the test typed; `patterns` (regular expression sources) add text to hide and `columns` add table headers whose cells are hidden; returns how many. */
function inPageBlur({ mask = [], typed = [], patterns = [], columns = [] }) {
  const users = ['[data-user]', '[class*=user-name]', '[class*=username]', '[class*=userName]', 'header [class*=user]', '[aria-label*="account" i]'];
  const extra = columns.map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const nameHeader = `^(full ?name|name|nome|client|cliente|customer|user|usu[aá]rio|person|pessoa|contact|contato|associad[oa]${extra.map((c) => `|${c}`).join('')})$`;
  const PATTERNS = [
    /[\w.+-]+@[\w-]+\.[\w.-]+/,
    /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/,
    /\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/,
    /(?:\+\d{1,3}[\s-]?)?\(?\d{2}\)?[\s-]?9?\d{4}[\s-]?\d{4}\b/,
    ...patterns.map((p) => new RegExp(p)),
  ];
  const luhn = (digits) => {
    let sum = 0;
    for (let i = 0; i < digits.length; i++) {
      let d = Number(digits[digits.length - 1 - i]);
      if (i % 2) { d *= 2; if (d > 9) d -= 9; }
      sum += d;
    }
    return sum % 10 === 0;
  };
  const card = (t) => (t.match(/\b(?:\d[ -]?){13,19}\b/g) || []).some((m) => luhn(m.replace(/\D/g, '')));
  const keep = new Set(typed.map((v) => v.trim()).filter(Boolean));
  const sensitive = (t) => {
    const s = (t || '').trim();
    if (!s || keep.has(s)) return false;
    return PATTERNS.some((re) => re.test(s)) || card(s);
  };
  const hits = new Set();
  const roots = [document];
  for (let i = 0; i < roots.length; i++) roots[i].querySelectorAll('*').forEach((x) => { if (x.shadowRoot) roots.push(x.shadowRoot); });
  const all = (sel) => roots.flatMap((r) => Array.from(r.querySelectorAll(sel)));
  for (const sel of mask) all(sel).forEach((e) => hits.add(e));
  for (const sel of users) { try { all(sel).forEach((e) => hits.add(e)); } catch (_) { continue; } }
  for (const root of roots) {
    const walker = document.createTreeWalker(root === document ? document.body : root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const p = n.parentElement;
      if (p && !['SCRIPT', 'STYLE', 'TITLE', 'OPTION'].includes(p.tagName) && sensitive(n.textContent)) hits.add(p);
    }
  }
  for (const i of all('input,textarea')) if (sensitive(i.value)) hits.add(i);
  for (const s of all('select')) if (Array.from(s.selectedOptions).some((o) => sensitive(o.textContent))) hits.add(s);
  const re = new RegExp(nameHeader, 'i');
  for (const table of all('table')) {
    const heads = Array.from(table.querySelectorAll('thead th, tr:first-child th'));
    heads.forEach((th, col) => {
      if (!re.test(th.textContent.trim())) return;
      for (const row of table.querySelectorAll('tbody tr')) {
        const cell = row.children[col];
        if (cell && !keep.has(cell.textContent.trim())) hits.add(cell);
      }
    });
  }
  for (const e of hits) {
    e.style.setProperty('filter', 'blur(6px)', 'important');
    e.setAttribute('data-anye2e-blur', '');
  }
  return hits.size;
}

/** Runs in the page: removes the blur that inPageBlur applied. */
function inPageUnblur() {
  const roots = [document];
  for (let i = 0; i < roots.length; i++) roots[i].querySelectorAll('*').forEach((x) => { if (x.shadowRoot) roots.push(x.shadowRoot); });
  for (const root of roots) {
    for (const e of root.querySelectorAll('[data-anye2e-blur]')) {
      e.style.removeProperty('filter');
      e.removeAttribute('data-anye2e-blur');
    }
  }
}

module.exports = { inPageBlur, inPageUnblur };
