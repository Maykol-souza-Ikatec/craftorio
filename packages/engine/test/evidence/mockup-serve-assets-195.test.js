// #195 the engine's /mockup/ route inlines what a sandboxed page cannot fetch back: stylesheets, their fonts
// (url() as data:), relative <img src>, and keeps a `$` of the CSS as it is (no replacement pattern).
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { serveMockupHttp } = require('@craftorio/engine/domains/mockup/mockup-serve');

function workspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mockup-assets-'));
  const p = path.join(root, 'mockups', 'p1');
  fs.mkdirSync(path.join(p, 'kit', 'fonts'), { recursive: true });
  fs.mkdirSync(path.join(p, 'screens', 'home'), { recursive: true });
  fs.writeFileSync(path.join(p, 'kit', 'fonts', 'inter.woff2'), Buffer.from('FONT'));
  fs.writeFileSync(path.join(p, 'kit', 'fonts.css'), "@font-face { font-family: Inter; src: url(fonts/inter.woff2) format('woff2'); }\n.price::before { content: '$'; }");
  fs.writeFileSync(path.join(p, 'screens', 'home', 'logo.png'), Buffer.from('PNG'));
  fs.writeFileSync(path.join(p, 'screens', 'home', 'index.html'),
    '<html><head><link rel="stylesheet" href="../../kit/fonts.css"></head><body><img src="logo.png" alt="logo"><img src="../../../../secret.png"><p>tail</p></body></html>');
  fs.writeFileSync(path.join(root, 'secret.png'), Buffer.from('NO'));
  return root;
}

test('fonts, images and a $ in the CSS: inlined as data:, the page intact', async () => {
  const root = workspace();
  const answer = await serveMockupHttp('/mockup/p1/screens/home/index.html', root);
  const html = answer.body.toString();
  assert.match(html, /url\(data:font\/woff2;base64,Rk9OVA==\)/);
  assert.match(html, /<img src="data:image\/png;base64,UE5H" alt="logo">/);
  assert.match(html, /content: '\$'; }<\/style><\/head>/);
  assert.match(html, /<p>tail<\/p>/);
  // a path out of the mockup folder stays as written (never read)
  assert.match(html, /<img src="\.\.\/\.\.\/\.\.\/\.\.\/secret\.png">/);
  assert.doesNotMatch(html, /Tk8=/);
});

test('an image above the data: limit (4 MiB) stays as it was written, not inlined', async () => {
  const root = workspace();
  const home = path.join(root, 'mockups', 'p1', 'screens', 'home');
  fs.writeFileSync(path.join(home, 'big.png'), Buffer.alloc(4 * 1024 * 1024 + 1, 7));
  fs.writeFileSync(path.join(home, 'index.html'), '<html><body><img src="big.png" alt="big"><img src="logo.png" alt="logo"></body></html>');
  const answer = await serveMockupHttp('/mockup/p1/screens/home/index.html', root);
  const html = answer.body.toString();
  assert.match(html, /<img src="big\.png" alt="big">/);
  assert.match(html, /<img src="data:image\/png;base64,UE5H" alt="logo">/);
});

test('a url() inside a <style> of the page itself becomes a data: address', async () => {
  const root = workspace();
  const home = path.join(root, 'mockups', 'p1', 'screens', 'home');
  fs.writeFileSync(path.join(home, 'index.html'),
    "<html><head><style>.hero { background: url('logo.png'); } .ext { background: url(https://example.com/x.png); }</style></head><body></body></html>");
  const answer = await serveMockupHttp('/mockup/p1/screens/home/index.html', root);
  const html = answer.body.toString();
  assert.match(html, /\.hero \{ background: url\('data:image\/png;base64,UE5H'\); \}/);
  assert.match(html, /\.ext \{ background: url\(https:\/\/example\.com\/x\.png\); \}/);
});

test('a path that is not a mockup answers null', () => {
  assert.strictEqual(serveMockupHttp('/api/manifest', os.tmpdir()), null);
});
