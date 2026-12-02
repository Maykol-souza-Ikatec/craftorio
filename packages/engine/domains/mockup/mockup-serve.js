// @ts-check
// What a mockup's sandboxed canvas loads (#625, moved here from apps/desktop/host/mockups-window.js by #195 so
// the engine's HTTP server serves it too): the files of <workspace>/mockups/<projectId>/.
// - locateMockup(url, workspace): the one check of a mockup://<projectId>/<path> address → { base, file }, or null
//   (another scheme, a traversal, plain or percent-encoded, a .git path); resolveMockupRequest(url, ws) its file;
// - serveMockup(url, workspace) → { status, headers, body }: the file with MOCKUP_CSP (no network: default-src and
//   connect-src 'none', inline scripts and styles of the agent's markup only); an html page gets the inspector
//   (fronts/plan/views/mockups/mockup-inspector.js) and axe (D11, when axe-core is installed) injected before
//   </body>; #835 `?at=<sha>` answers the file of that commit (git show, the editor's Compare sides); 404 for a
//   refused or missing path. The desktop app's mockup:// protocol (apps/desktop/host/main.js) answers it.
// - #195 serveMockupHttp(rawUrl, workspace): GET /mockup/<projectId>/<path> on the engine's server (a browser, or
//   the desktop app showing a remote engine): the same answer from the raw request url (never new URL(): it folds
//   `..` away before the check) with MOCKUP_HTTP_CSP: the `sandbox allow-scripts` directive (no
//   allow-same-origin: an opaque origin even when the address is opened alone, so no cookie, no /api, no
//   window.api), 'self' instead of mockup:, frame-ancestors 'self'. An html page also gets its relative
//   stylesheets inlined and their url() and its <img src> as data: addresses (an opaque-origin frame asks for
//   fonts with `Origin: null`, which the server refuses, and its subresources may go without the cookie).
//   It answers null for any other path: the server's one test of a mockup path.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { appRoot } = require('@craftorio/engine/domains/workspace/app-root');
const { engineGitEnv, withSafeGit } = require('@craftorio/engine/engine/engine-git');

const MOCKUP_CSP = [
  "default-src 'none'",
  "connect-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline' mockup:",
  'img-src mockup: data:',
  'font-src mockup: data:',
  "form-action 'none'",
].join('; ');
// #195 the same policy over HTTP: sandboxed, the engine's own origin instead of mockup:
const MOCKUP_HTTP_CSP = [
  'sandbox allow-scripts',
  ...MOCKUP_CSP.replace(/mockup:/g, "'self'").split('; '),
  "base-uri 'none'",
  "frame-ancestors 'self'",
].join('; ');
const HTTP_PREFIX = /^\/mockup\//;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
};
// the element inspector, run inside the canvas (the index.html page loads the same file for the editor)
const inspectorFile = () => path.join(appRoot(), 'fronts', 'plan', 'views', 'mockups', 'mockup-inspector.js');

// D11: axe on every version, inside the canvas (its origin is opaque: the editor cannot reach in), with
// the screenshot checks' rules (packages/engine/domains/evidence/ui-review-checks.js AXE_RULES); the
// result goes to the editor as { type: 'mockup:axe', violations: [{ id, impact, help, nodes }] }.
// axe-core is a development dependency: without it (a packaged app) the canvas only has the inspector.
// The tag is cached per resolved file (resolved on every call: a test can hide axe-core).
const axeScripts = new Map();
function axeTag() {
  let file;
  try { file = require.resolve('axe-core/axe.min.js'); } catch { return ''; }
  if (axeScripts.has(file)) return axeScripts.get(file);
  let axeScript = '';
  try {
    const source = fs.readFileSync(file, 'utf8');
    const { AXE_RULES } = require('@craftorio/engine/domains/evidence/ui-review-checks');
    const run = `window.addEventListener('load', async () => {
      if (!window.axe || window.parent === window) return;
      try {
        const r = await window.axe.run(document, { runOnly: { type: 'rule', values: ${JSON.stringify(Object.keys(AXE_RULES))} }, resultTypes: ['violations'] });
        window.parent.postMessage({ type: 'mockup:axe', violations: r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length })) }, '*');
      } catch (e) { window.parent.postMessage({ type: 'mockup:axe', error: String((e && e.message) || e) }, '*'); }
    });`;
    axeScript = [source, run].map((s) => `<script>${s.replace(/<\/script/gi, '<\\/script')}</script>`).join('');
  } catch (e) { console.error('[mockups] no axe in the canvas:', e.message); }
  axeScripts.set(file, axeScript);
  return axeScript;
}

// mockup://<projectId>/<path> → the file under <workspace>/mockups/<projectId>/, or null
function resolveMockupRequest(url, workspace) {
  return locateMockup(url, workspace)?.file ?? null;
}

// the one check of a mockup:// url: { base: <workspace>/mockups/<projectId>, file }, or null
function locateMockup(url, workspace) {
  // the raw string, never new URL(): it would fold `..` and `%2e%2e` away before the check
  const m = /^mockup:\/\/([^/?#]+)(\/[^?#]*)?/i.exec(String(url ?? ''));
  if (!m || !workspace) return null;
  let segments;
  try { segments = [m[1], ...(m[2] || '').split('/')].map((s) => decodeURIComponent(s)).filter((s) => s !== ''); } catch { return null; }
  if (segments.length < 2) return null;
  if (segments.some((s) => s === '.' || s === '..' || /[\\/\0]/.test(s) || s.toLowerCase() === '.git')) return null;
  const base = path.join(workspace, 'mockups', segments[0]);
  const file = path.join(base, ...segments.slice(1));
  return file.startsWith(base + path.sep) ? { base, file } : null;
}

// #835 Compare: `?at=<sha>` serves the file as it was in that commit of the mockup repository
function readAt({ base, file }, url) {
  const at = /[?&]at=([0-9a-f]{7,40})(?:[&#]|$)/i.exec(String(url));
  if (!at) return fs.promises.readFile(file);
  const relPath = path.relative(base, file).split(path.sep).join('/');
  return new Promise((resolve, reject) => {
    execFile('git', withSafeGit(['show', `${at[1]}:${relPath}`]), { env: engineGitEnv(), cwd: base, encoding: 'buffer', maxBuffer: 32 * 1024 * 1024, windowsHide: true }, (err, out) => (err ? reject(err) : resolve(out)));
  });
}

// What protocol.handle('mockup') answers: { status, headers, body }; `transform(html, found)` rewrites an html page
/**
 * @param {string} url
 * @param {string | null | undefined} workspace
 * @param {{ csp?: string, transform?: ((html: string, found: { base: string, file: string }) => Promise<string>) | null }} [options]
 */
async function serveMockup(url, workspace, { csp = MOCKUP_CSP, transform = null } = {}) {
  const found = locateMockup(url, workspace);
  const missing = { status: 404, headers: { 'content-type': 'text/plain', 'content-security-policy': csp }, body: 'Not found' };
  if (!found) return missing;
  let body;
  try { body = await readAt(found, url); } catch { return missing; }
  const ext = path.extname(found.file).toLowerCase();
  if (ext === '.html') {
    let inspector = '';
    try { inspector = await fs.promises.readFile(inspectorFile(), 'utf8'); } catch (e) { console.error('[mockups] no inspector:', e.message); }
    const script = `<script>${inspector.replace(/<\/script/gi, '<\\/script')}</script>${axeTag()}`;
    let html = body.toString('utf8');
    if (transform) html = await transform(html, found);
    const at = html.toLowerCase().lastIndexOf('</body>');
    body = at >= 0 ? html.slice(0, at) + script + html.slice(at) : html + script;
  }
  return { status: 200, headers: { 'content-type': TYPES[ext] || 'application/octet-stream', 'content-security-policy': csp }, body };
}

// #195 a relative address (no scheme, not rooted, not a fragment) of a file next to the page
const RELATIVE = (u) => !/^([a-z][a-z0-9+.-]*:|\/|#)/i.test(u);
// a relative address resolved from dir, checked by locateMockup inside the page's own mockup folder, or null
function locateRelative(dir, href, { base }) {
  let segments;
  try { segments = href.split(/[?#]/)[0].split('/').map((s) => decodeURIComponent(s)); } catch { return null; }
  const target = path.resolve(dir, ...segments);
  const rel = path.relative(base, target).split(path.sep).map(encodeURIComponent).join('/');
  return locateMockup(`mockup://${encodeURIComponent(path.basename(base))}/${rel}`, path.dirname(path.dirname(base)));
}

// #195 text.replace with an async replacer (the replacement is never read as a `$` pattern)
async function replaceAsync(text, re, fn) {
  const parts = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    parts.push(text.slice(last, m.index), await fn(...m));
    last = /** @type {number} */ (m.index) + m[0].length;
  }
  return parts.join('') + text.slice(last);
}

// #195 an html page's relative stylesheets (<link rel="stylesheet" href="../../kit/tokens.css">) inlined in <style>,
// each through locateMockup (a traversal or a missing file keeps its <link>); a relative url() inside is rewritten
// to stay relative to the page
async function inlineStylesheets(html, found) {
  const pageDir = path.dirname(found.file);
  return replaceAsync(html, /<link\b[^>]*>/gi, async (tag) => {
    if (!/\brel\s*=\s*["']?stylesheet/i.test(tag)) return tag;
    const href = /\bhref\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    if (!href || !RELATIVE(href)) return tag;
    const css = locateRelative(pageDir, href, found);
    if (!css) return tag;
    let text;
    try { text = await fs.promises.readFile(css.file, 'utf8'); } catch { return tag; }
    const cssDir = path.dirname(css.file);
    text = text.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (all, q, u) => {
      if (!RELATIVE(u)) return all;
      const target = path.relative(pageDir, path.resolve(cssDir, ...u.split('/'))).split(path.sep).join('/');
      return `url(${q}${target}${q})`;
    });
    return `<style>${text.replace(/<\/style/gi, '<\\/style')}</style>`;
  });
}

// #195 a file of the page's mockup folder as a data: address (or null: refused, missing or past DATA_URI_MAX):
// the sandboxed page's fonts and images never go back to the server (an opaque origin asks for a font with
// `Origin: null`, refused there, and its subresources may go without the cookie)
const DATA_URI_MAX = 4 * 1024 * 1024;
async function dataUri(dir, href, found) {
  const asset = locateRelative(dir, href, found);
  if (!asset) return null;
  let data;
  try { data = await fs.promises.readFile(asset.file); } catch { return null; }
  if (data.length > DATA_URI_MAX) return null;
  return `data:${TYPES[path.extname(asset.file).toLowerCase()] || 'application/octet-stream'};base64,${data.toString('base64')}`;
}

// #195 the relative url() of every <style> (the inlined stylesheets' too) and the relative <img src> as data:
async function inlineAssets(html, found) {
  const pageDir = path.dirname(found.file);
  const urls = (css) => replaceAsync(css, /url\(\s*(["']?)([^"')]+)\1\s*\)/gi, async (all, q, u) => {
    if (!RELATIVE(u)) return all;
    const data = await dataUri(pageDir, u, found);
    return data ? `url(${q}${data}${q})` : all;
  });
  const styled = await replaceAsync(html, /(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, async (all, open, css, close) => open + await urls(css) + close);
  return replaceAsync(styled, /<img\b[^>]*>/gi, (tag) => replaceAsync(tag, /((?<![\w-])src\s*=\s*)(["'])([^"']+)\2/gi, async (all, attr, q, u) => {
    if (!RELATIVE(u)) return all;
    const data = await dataUri(pageDir, u, found);
    return data ? `${attr}${q}${data}${q}` : all;
  }));
}

// #195 what the HTTP route does to an html page: its stylesheets, fonts and images inlined
const inlineSubresources = async (html, found) => inlineAssets(await inlineStylesheets(html, found), found);

// #195 GET /mockup/<projectId>/<path> → the same answer, from the raw request url; null when not a mockup path
function serveMockupHttp(rawUrl, workspace) {
  const raw = String(rawUrl ?? '');
  if (!HTTP_PREFIX.test(raw)) return null;
  return serveMockup(raw.replace(HTTP_PREFIX, 'mockup://'), workspace, { csp: MOCKUP_HTTP_CSP, transform: inlineSubresources });
}

module.exports = {
  locateMockup,
  MOCKUP_CSP,
  MOCKUP_HTTP_CSP,
  resolveMockupRequest,
  serveMockup,
  serveMockupHttp,
};
