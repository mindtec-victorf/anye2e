'use strict';

/** Runs in the page: lists interactive elements and dialogs with role, accessible name, state, box and a unique css path. */
function inPageMap(ignore, only) {
  const SEL = 'a[href],button,input:not([type=hidden]),select,textarea,summary,dialog,[role=button],[role=link],[role=checkbox],[role=radio],[role=tab],[role=menuitem],[role=combobox],[role=textbox],[role=switch],[onclick],[contenteditable=true]';
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const roleOf = (el) => {
    const r = el.getAttribute('role');
    if (r) return r;
    const tag = el.tagName.toLowerCase();
    const type = (el.getAttribute('type') || 'text').toLowerCase();
    if (tag === 'a') return 'link';
    if (tag === 'button' || tag === 'summary') return 'button';
    if (tag === 'select') return 'combobox';
    if (tag === 'textarea') return 'textbox';
    if (tag === 'dialog') return 'dialog';
    if (tag === 'input') {
      if (['checkbox', 'radio'].includes(type)) return type;
      if (['submit', 'button', 'reset', 'image'].includes(type)) return 'button';
      if (type === 'file') return 'file';
      return 'textbox';
    }
    return el.isContentEditable ? 'textbox' : 'button';
  };
  const ownText = (node) => {
    const c = node.cloneNode(true);
    c.querySelectorAll('input,select,textarea,script,style,[aria-hidden=true]').forEach((x) => x.remove());
    return clean(c.textContent);
  };
  const nameOf = (el) => {
    const aria = el.getAttribute('aria-label');
    if (aria) return clean(aria);
    const by = el.getAttribute('aria-labelledby');
    if (by) return clean(by.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' '));
    if (el.labels && el.labels.length) return ownText(el.labels[0]);
    const tag = el.tagName.toLowerCase();
    if (tag === 'input' && ['submit', 'button', 'reset'].includes(el.type)) return clean(el.value);
    if (!['input', 'select', 'textarea', 'dialog'].includes(tag)) {
      const t = ownText(el);
      if (t) return t;
    }
    if (tag === 'dialog') return clean(el.querySelector('h1,h2,h3,legend')?.textContent || '');
    return clean(el.getAttribute('title') || el.getAttribute('placeholder') || el.querySelector('img[alt]')?.alt || '');
  };
  const localCss = (el, root) => {
    const unique = (s) => { try { return root.querySelectorAll(s).length === 1; } catch (_) { return false; } };
    const esc = (v) => CSS.escape(v);
    if (el.id && unique('#' + esc(el.id))) return '#' + esc(el.id);
    const tag = el.tagName.toLowerCase();
    const nm = el.getAttribute('name');
    if (nm && unique(`${tag}[name="${nm}"]`)) return `${tag}[name="${nm}"]`;
    const parts = [];
    let n = el;
    while (n && n.nodeType === 1 && n !== document.documentElement) {
      const t = n.tagName.toLowerCase();
      if (n.id && unique('#' + esc(n.id))) { parts.unshift('#' + esc(n.id)); break; }
      const sib = Array.from(n.parentNode.children).filter((x) => x.tagName === n.tagName);
      parts.unshift(sib.length > 1 ? `${t}:nth-of-type(${sib.indexOf(n) + 1})` : t);
      const s = parts.join(' > ');
      if (unique(s)) return s;
      if (!n.parentElement) break;
      n = n.parentElement;
    }
    return parts.join(' > ');
  };
  const cssOf = (el) => {
    const root = el.getRootNode();
    return root instanceof ShadowRoot ? `${cssOf(root.host)} >> ${localCss(el, root)}` : localCss(el, document);
  };
  const roots = [document];
  for (let i = 0; i < roots.length; i++) roots[i].querySelectorAll('*').forEach((x) => { if (x.shadowRoot) roots.push(x.shadowRoot); });
  const isIgnored = (el) => ignore.some((s) => { try { return !!el.closest(s); } catch (_) { return false; } });
  const modal = document.querySelector('dialog:modal');
  const reachable = (el) => !el.closest('[inert]') && (!modal || modal.contains(el));
  const elements = [];
  for (const el of only ? [only] : roots.flatMap((r) => Array.from(r.querySelectorAll(SEL)))) {
    const rects = el.getClientRects();
    const st = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const e = {
      role: roleOf(el), name: nameOf(el), tag: el.tagName.toLowerCase(),
      visible: reachable(el) && rects.length > 0 && st.visibility !== 'hidden' && st.display !== 'none' && r.width > 0 && r.height > 0,
      box: [Math.round(r.x + scrollX), Math.round(r.y + scrollY), Math.round(r.width), Math.round(r.height)],
      css: cssOf(el),
    };
    if (el.type && el.tagName === 'INPUT') e.type = el.type;
    if (el.required) e.required = true;
    const mask = el.getAttribute('data-mask') || el.getAttribute('data-inputmask') || el.getAttribute('pattern');
    if (mask) e.mask = mask;
    if (el.tagName === 'SELECT') e.options = Array.from(el.options).map((o) => clean(o.textContent));
    if (isIgnored(el)) e.ignored = true;
    if (el.closest('tbody, [role=rowgroup], [role=row]')) e.row = true;
    elements.push(e);
  }
  return { url: location.href, title: clean(document.title), elements };
}

/** Builds the script injected in every page of a recorded test: it reports clicks, typing and choices by accessible name. */
function recorderScript() {
  return `window.__anye2eMap = ${inPageMap.toString()};
(() => {
  const SEL = 'a[href],button,input,select,textarea,summary,[role=button],[role=link],[role=checkbox],[role=radio],[role=tab],[role=menuitem],[role=combobox],[role=switch],[onclick]';
  const send = (action, el, value) => {
    const i = window.__anye2eMap([], el).elements[0] || {};
    window.__anye2eStep({ action, name: i.name || '', css: i.css || '', value });
  };
  document.addEventListener('click', (e) => {
    const el = e.target.closest && e.target.closest(SEL);
    if (!el) return;
    const type = (el.type || '').toLowerCase();
    if ((el.tagName === 'INPUT' && !['submit', 'button', 'reset', 'image'].includes(type)) || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA') return;
    send('click', el);
  }, true);
  document.addEventListener('change', (e) => {
    const el = e.target;
    const type = (el.type || '').toLowerCase();
    if (el.tagName === 'SELECT') send('select', el, (el.options[el.selectedIndex] || {}).text.trim());
    else if (type === 'checkbox' || type === 'radio') { if (el.checked) send('check', el); }
    else if (type === 'file') send('upload', el, el.files[0] ? el.files[0].name : '');
  }, true);
  document.addEventListener('input', (e) => {
    const el = e.target;
    const type = (el.type || '').toLowerCase();
    const hidden = type === 'password' || /one-time-code|cc-|password/.test(el.autocomplete || '');
    if ((el.tagName === 'INPUT' && !['checkbox', 'radio', 'file'].includes(type)) || el.tagName === 'TEXTAREA') send('fill', el, hidden ? 'env:ANYE2E_SECRET' : el.value);
  }, true);
})();`;
}

module.exports = { recorderScript, inPageMap };
