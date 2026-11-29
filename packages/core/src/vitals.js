'use strict';

/** Installs browser observers that record TTFB, LCP, CLS and INP for every page into window.__anye2eVitals. */
function installVitals() {
  const v = { url: location.href, ttfbMs: null, lcpMs: null, cls: 0, inpMs: null };
  window.__anye2eVitals = v;
  const nav = () => {
    const e = performance.getEntriesByType('navigation')[0];
    if (e) v.ttfbMs = Math.round(e.responseStart - e.requestStart);
  };
  if (document.readyState === 'complete') nav(); else addEventListener('load', nav);
  const observe = (type, fn, opts = {}) => {
    try { new PerformanceObserver((list) => list.getEntries().forEach(fn)).observe({ type, buffered: true, ...opts }); } catch (_) { v[`${type}Unsupported`] = true; }
  };
  observe('largest-contentful-paint', (e) => { v.lcpMs = Math.round(e.startTime); });
  observe('layout-shift', (e) => { if (!e.hadRecentInput) v.cls = Math.round((v.cls + e.value) * 1000) / 1000; });
  observe('event', (e) => { v.inpMs = Math.max(v.inpMs || 0, Math.round(e.duration)); }, { durationThreshold: 16 });
  addEventListener('pagehide', () => { if (window.__anye2eReport) window.__anye2eReport(v); });
}

module.exports = { installVitals };
