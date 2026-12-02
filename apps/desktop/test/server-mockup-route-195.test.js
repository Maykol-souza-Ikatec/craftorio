// #195 mockups with a remote engine (acceptance tests, written before the code): the engine's HTTP server
// (packages/engine/server) serves the mockup content a browser, or the desktop app showing a remote engine, draws
// in its sandboxed iframes (the kit's samples, the editor's canvas), as mockup:// does on the desktop's own engine
// (apps/desktop/host/mockups-window.js serveMockup). The contract assumed:
// - GET /mockup/<projectId>/<path> (the mockup:// address mockup://<projectId>/<path> on the engine's origin,
//   query kept: kit/components.html?only=…) answers <workspace>/mockups/<projectId>/<path>;
// - behind the server token like every other route (Authorization: Bearer, or the cookie): 401 without it;
// - sandboxed like mockup://: a Content-Security-Policy with the `sandbox` directive WITHOUT allow-same-origin (an
//   opaque origin even when the address is opened on its own: no cookie, no /api, no window.api) and
//   connect-src 'none' (no network); the token never in the body;
// - a traversal (`..`, plain or percent-encoded) or a .git path is refused (4xx), never a file outside the project;
// - over HTTP the server has no host: mockups:open-editor answers { opened: false, reason: 'no-host' }.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { setupWorkspace } = require('@craftorio/engine/domains/workspace/workspace');
const { createService } = require('@craftorio/engine/service');
const { createServer } = require('@craftorio/engine/server');

const TOKEN = 'test-token-195-0123456789abcdef';
const GIT_VARS = ['GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM', 'GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL'];
const SCREEN_TEXT = 'Orders screen 195';
const KIT_PAGE = '<!doctype html><html><head><title>Kit</title></head><body><p class="kit-195">Kit sample 195</p></body></html>\n';

function rm(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* best effort */ }
}

// isolated git identity for the mockups' own commits; process.env restored after
function isolateGit(t) {
  const cfgDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mockup-route-cfg-195-'));
  const cfg = path.join(cfgDir, 'config');
  fs.writeFileSync(cfg, '[user]\n\tname = Test\n\temail = test@example.com\n[init]\n\tdefaultBranch = main\n[core]\n\tautocrlf = false\n');
  const saved = Object.fromEntries(GIT_VARS.map((k) => [k, process.env[k]]));
  Object.assign(process.env, {
    GIT_CONFIG_GLOBAL: cfg, GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.com', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.com',
  });
  t.after(() => {
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    rm(cfgDir);
  });
}

// a server on a random port over a temp workspace with project p1, one mockup screen and a kit page
async function start(t) {
  isolateGit(t);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mockup-route-ws-195-'));
  process.env.CRAFTORIO_SIMULATION_ONLY = '1'; // tests never call real models
  const service = createService({ host: { trashItem: async () => {}, appVersion: '1.2.3', isPackaged: false } });
  const ws = setupWorkspace(dir, { persist: false });
  service.setWorkspace(ws);
  fs.writeFileSync(path.join(ws.projects, 'p1.json'), JSON.stringify({ name: 'Project One', folder: '' }, null, 2));
  const mockups = require('@craftorio/engine/fronts/plan/domains/mockups');
  const { slug } = await mockups.createScreen(ws.root, 'p1', { title: 'Orders', html: `<main><h1>${SCREEN_TEXT}</h1></main>`, source: { kind: 'prompt' } });
  fs.mkdirSync(path.join(ws.root, 'mockups', 'p1', 'kit'), { recursive: true });
  fs.writeFileSync(path.join(ws.root, 'mockups', 'p1', 'kit', 'components.html'), KIT_PAGE);
  // a file outside the project's mockups a traversal would reach
  fs.writeFileSync(path.join(ws.root, 'mockups', 'secret-195.txt'), 'outside the project');
  const server = createServer({ service, token: TOKEN });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    service.shutdown();
    await new Promise((r) => server.close(r));
    rm(dir);
  });
  return { base, slug };
}

// raw request (no URL normalization: a traversal reaches the server as written)
function request(base, { method = 'GET', path: p = '/', headers = {}, body } = {}) {
  const u = new URL(base);
  return new Promise((resolve, reject) => {
    const req = http.request({ host: u.hostname, port: u.port, method, path: p, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* not JSON */ }
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on('error', reject);
    if (body !== undefined) req.write(typeof body === 'string' ? body : JSON.stringify(body));
    req.end();
  });
}
const bearer = { Authorization: `Bearer ${TOKEN}` };
// the CSP's directives by name: { sandbox: ['allow-scripts'], 'connect-src': ["'none'"], … }
const directives = (csp) => Object.fromEntries(String(csp || '').split(';').map((d) => d.trim().split(/\s+/)).filter((d) => d[0]).map(([k, ...v]) => [k.toLowerCase(), v]));

test('#195 GET /mockup/<project>/screens/<slug>/index.html needs the token, then answers the screen\'s html sandboxed', async (t) => {
  const { base, slug } = await start(t);
  const p = `/mockup/p1/screens/${slug}/index.html`;
  const anonymous = await request(base, { path: p });
  const res = await request(base, { path: p, headers: bearer });
  const csp = directives(res.headers['content-security-policy']);
  assert.equal(anonymous.status, 401);
  assert.equal(anonymous.text.includes(SCREEN_TEXT), false, 'no screen without the token');
  assert.deepEqual([res.status, /^text\/html/.test(String(res.headers['content-type'])), res.text.includes(SCREEN_TEXT)], [200, true, true], `${res.status} ${res.text.slice(0, 200)}`);
  assert.deepEqual([
    'sandbox' in csp,
    (csp.sandbox || []).includes('allow-same-origin'),
    (csp['connect-src'] || []).join(' '),
  ], [true, false, "'none'"], String(res.headers['content-security-policy']));
  assert.equal(res.text.includes(TOKEN), false, 'the token never reaches the mockup');
});

test('#195 GET /mockup/<project>/kit/components.html?only=… answers the kit page, sandboxed the same way', async (t) => {
  const { base } = await start(t);
  const res = await request(base, { path: '/mockup/p1/kit/components.html?only=button-primary&size=s&bg=project', headers: bearer });
  const csp = directives(res.headers['content-security-policy']);
  assert.deepEqual([res.status, res.text.includes('Kit sample 195'), 'sandbox' in csp, (csp['connect-src'] || []).join(' ')], [200, true, true, "'none'"]);
});

test('#195 the mockup route refuses a traversal (plain or percent-encoded) and a .git path', async (t) => {
  const { base } = await start(t);
  const paths = [
    '/mockup/p1/../secret-195.txt',
    '/mockup/p1/%2e%2e/secret-195.txt',
    '/mockup/p1/..%2fsecret-195.txt',
    '/mockup/p1/.git/HEAD',
  ];
  const out = [];
  for (const p of paths) {
    const res = await request(base, { path: p, headers: bearer });
    out.push([p, res.status >= 400 && res.status < 500, res.text.includes('outside the project') || /^ref:/.test(res.text)]);
  }
  assert.deepEqual(out, paths.map((p) => [p, true, false]));
});

test('#195 over HTTP the server has no host: mockups:open-editor answers opened false with reason "no-host"', async (t) => {
  const { base, slug } = await start(t);
  const res = await request(base, { method: 'POST', path: '/api/mockups:open-editor', headers: { ...bearer, 'Content-Type': 'application/json' }, body: { arg: { projectId: 'p1', slug } } });
  assert.deepEqual([res.status, res.json?.result?.opened ?? null, res.json?.result?.reason ?? null], [200, false, 'no-host'], res.text.slice(0, 300));
});
