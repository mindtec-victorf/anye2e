'use strict';
const http = require('http');

const TOKEN = process.env.ANYE2E_TOKEN || 'secret';
const records = [];
let nextId = 1;

function page(title, body) {
  return `<!doctype html><html><head><title>${title}</title></head><body><h1>${title}</h1>${body}</body></html>`;
}

function json(res, status, data, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; });
    req.on('end', () => resolve(data ? JSON.parse(data) : {}));
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const timing = { 'server-timing': 'app;dur=12.5, db;dur=3;desc="queries=4"' };
  if (url.pathname.startsWith('/_anye2e/')) {
    if (!process.env.FIXTURE_NO_TOKEN && req.headers['x-anye2e-token'] !== TOKEN) return json(res, 401, { error: 'invalid token' });
    const body = await readBody(req);
    if (url.pathname === '/_anye2e/factory') {
      const session = /(?:^|;\s*)session=([^;]+)/.exec(req.headers.cookie || '');
      const rec = { model: body.model, id: nextId++, attributes: body.attributes || {}, by: req.headers.authorization || (session && session[1]) || null };
      records.push(rec);
      return json(res, 201, rec);
    }
    if (url.pathname === '/_anye2e/login') {
      const id = nextId++;
      return json(res, 200, { id }, { 'set-cookie': `session=user-${id}; Path=/; HttpOnly` });
    }
    return json(res, 404, {});
  }
  if (url.pathname === '/echo-headers') return json(res, 200, req.headers);
  if (url.pathname === '/slow') {
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.write('a');
    return setTimeout(() => res.end('b'), Number(url.searchParams.get('ms') || 150));
  }
  if (url.pathname === '/benefits/new') {
    res.writeHead(200, { 'content-type': 'text/html', ...timing });
    return res.end(page('New benefit', '<form method="post" action="/benefits"><label>Name <input name="name" required></label><label>Category <select name="category"><option>Health</option><option>Food</option></select></label><label>Password <input type="password" name="pw"></label><button type="submit">Save</button></form>'));
  }
  if (url.pathname === '/benefits' && req.method === 'POST') {
    let data = '';
    req.on('data', (c) => { data += c; });
    req.on('end', () => {
      const f = new URLSearchParams(data);
      records.push({ model: 'Benefit', id: nextId++, attributes: { name: f.get('name') } });
      res.writeHead(303, { location: '/benefits' });
      res.end();
    });
    return undefined;
  }
  if (url.pathname === '/benefits') {
    res.writeHead(200, { 'content-type': 'text/html', ...timing });
    const rows = records.filter((r) => r.model === 'Benefit').map((r) => `<li>${r.attributes.name || r.id}</li>`).join('');
    const who = (req.headers.cookie || '').match(/session=([^;]+)/);
    return res.end(page('Benefits', `<p id="who">${who ? who[1] : 'guest'}</p><p class="owner">ana@acme.com</p><ul>${rows}</ul><img src="/pixel.png">`));
  }
  const edit = url.pathname.match(/^\/benefits\/(\d+)\/edit$/);
  if (edit) {
    res.writeHead(200, { 'content-type': 'text/html', ...timing });
    return res.end(page(`Edit ${edit[1]}`, '<form><input name="name"></form>'));
  }
  if (url.pathname === '/pixel.png') { res.writeHead(200, { 'content-type': 'image/png' }); return res.end(Buffer.alloc(10)); }
  res.writeHead(404, { 'content-type': 'text/html' });
  res.end(page('Not found', ''));
});

server.listen(Number(process.env.PORT || 0), '127.0.0.1', () => {
  process.stdout.write(`listening ${server.address().port}\n`);
});
