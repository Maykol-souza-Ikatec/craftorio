// #166 the "New dependency" gate card (gate-panel.js gateDependenciesHtml): every package that asks for
// attention (`dependencies.attention`, the engine lists them first) is shown, clean ones fill up to 30, then
// "and N more"; an older gate record without `attention` shows its whole list. Evaluated in a vm sandbox with
// app.js's esc and the real gate-panel.js, as gate-environment-30.test.js does.
const test = require('node:test');
const assert = require('node:assert/strict');
const { withRegistries } = require('../page-registries');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox');

const renderer = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const appSrc = ['dom.js', 'page-state.js', 'view-registry.js', 'app.js'].map((f) => read(renderer, f)).join('\n');
const gateSrc = read(renderer, 'gate-panel.js');

function sandboxOf(t) {
  const esc = /const esc = \(s\) => [^\n]+/.exec(appSrc)?.[0];
  assert.ok(esc, 'esc not found in app.js: the source moved');
  const sandbox = {
    state: { runs: new Map() },
    document: { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null },
    api: {},
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  withI18n(sandbox);
  const before = sandbox.I18n.getLanguage();
  sandbox.I18n.setLanguage('en');
  t.after(() => sandbox.I18n.setLanguage(before));
  withRegistries(sandbox); // scripts register into PageBoot and Actions at load (#245)
  vm.createContext(sandbox);
  vm.runInContext(esc, sandbox);
  vm.runInContext(gateSrc, sandbox);
  return sandbox;
}

// `risky` packages with an install script first (as the engine orders them), then `clean` transitive ones
function packagesOf(risky, clean) {
  const list = [];
  for (let i = 0; i < risky; i++) {
    list.push({ name: `risky-${i}`, version: '1.0.0', change: 'added', direct: false, warnings: ['install_script'], installScript: `node install-${i}.js` });
  }
  for (let i = 0; i < clean; i++) list.push({ name: `clean-${i}`, version: '2.0.0', change: 'added', direct: false, warnings: [] });
  return list;
}

const count = (html, needle) => html.split(needle).length - 1;
const html = (s, dependencies) => String(s.gateDependenciesHtml({ step_id: 'dependency_gate', dependencies }));

test('#166 gate card: fewer packages asking for attention than 30 cuts only clean ones, then "and N more"', (t) => {
  const s = sandboxOf(t);
  const out = html(s, { packages: packagesOf(3, 42), attention: 3, reason: 'parse dates' });
  assert.equal(count(out, 'data-testid="dependency-gate-package"'), 30);
  for (let i = 0; i < 3; i++) assert.equal(out.includes(`node install-${i}.js`), true, `install script ${i} listed`);
  assert.equal(out.includes('>clean-26<'), true, 'the 27th clean package (30th line) is listed');
  assert.equal(out.includes('>clean-27<'), false, 'the next clean package is cut');
  assert.equal(out.includes('and 15 more'), true, out.slice(-300));
});

test('#166 gate card: more than 30 packages asking for attention are all listed, clean ones are cut', (t) => {
  const s = sandboxOf(t);
  const out = html(s, { packages: packagesOf(34, 5), attention: 34 });
  assert.equal(count(out, 'data-testid="dependency-gate-package"'), 34);
  assert.equal(out.includes('node install-33.js'), true, 'the last package asking for attention is listed');
  assert.equal(out.includes('>clean-0<'), false);
  assert.equal(out.includes('and 5 more'), true);
});

test('#166 gate card: an older gate record without attention shows its whole list, no "more" line', (t) => {
  const s = sandboxOf(t);
  const out = html(s, { packages: packagesOf(1, 44) });
  assert.equal(count(out, 'data-testid="dependency-gate-package"'), 45);
  assert.equal(out.includes('>clean-43<'), true);
  assert.equal(/and \d+ more/.test(out), false);
});

test('#166 gate card: 30 packages or fewer are all listed without a "more" line; no packages gives no card', (t) => {
  const s = sandboxOf(t);
  const out = html(s, { packages: packagesOf(0, 30), attention: 0 });
  assert.equal(count(out, 'data-testid="dependency-gate-package"'), 30);
  assert.equal(/and \d+ more/.test(out), false);
  assert.equal(html(s, { packages: [], attention: 0 }), '');
  assert.equal(String(s.gateDependenciesHtml({ step_id: 'code_review' })), '');
});
