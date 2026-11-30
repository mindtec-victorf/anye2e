'use strict';
const fs = require('fs');
const http = require('http');
const path = require('path');

const ROUTES = [
  { name: 'dashboard', uri: '/', methods: ['GET'], file: 'app/Http/Controllers/DashboardController.php' },
  { name: 'benefits.index', uri: '/benefits', methods: ['GET'], file: 'app/Http/Controllers/BenefitController.php' },
  { name: 'benefits.create', uri: '/benefits/new', methods: ['GET'], file: 'app/Http/Controllers/BenefitController.php' },
  { name: 'reports.index', uri: '/reports', methods: ['GET'], file: 'app/Http/Controllers/ReportController.php' },
];

/** Renders a small HTML page of the demo HR app. */
function page(title, body) {
  return `<!doctype html><html><head><title>${title}</title></head><body><nav>Acme HR</nav><h1>${title}</h1>${body}</body></html>`;
}

/** Counts the queries the benefits list makes: one per row when the controller loops over rows, as an N+1 bug would. */
function benefitQueries(projectDir) {
  const src = fs.readFileSync(path.join(projectDir, 'app/Http/Controllers/BenefitController.php'), 'utf8');
  return src.includes('foreach') ? 23 : 3;
}

/** Creates the demo HR app server, which reports Server-Timing with query counts read from the project's controllers. */
function createApp(projectDir) {
  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const send = (title, body, queries) => {
      res.writeHead(200, { 'content-type': 'text/html', 'server-timing': `app;dur=${8 + queries}, db;dur=${queries / 2};desc="queries=${queries}"` });
      res.end(page(title, body));
    };
    if (url.pathname === '/') return send('Dashboard', '<p>Welcome back</p>', 2);
    if (url.pathname === '/benefits') return send('Benefits', '<ul><li>Health</li><li>Food</li><li>Gym</li></ul>', benefitQueries(projectDir));
    if (url.pathname === '/benefits/new') return send('New benefit', '<form><label>Name <input name="name"></label><button>Save</button></form>', 1);
    if (url.pathname === '/reports') return send('Reports', '<table><tr><td>Q3</td></tr></table>', 4);
    res.writeHead(404, { 'content-type': 'text/html' });
    return res.end(page('Not found', ''));
  });
}

module.exports = { createApp, ROUTES };
