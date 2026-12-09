// The pages are generated from the module map (#242): the script and stylesheet lists of
// apps/desktop/renderer/index.html and apps/web/renderer/index.html are written from fronts/modules.json
// (scripts/front-page.js), committed, and `npm run check`'s `generated` rule (scripts/generated-files.js
// checkGenerated) fails when a committed page differs from the generated one, as for contract.json.
// Each test works on a scratch copy of the checkout's tracked sources (no tests, docs or images).

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const DESKTOP = 'apps/desktop/renderer/index.html';
const WEB = 'apps/web/renderer/index.html';
const checkGenerated = (root) => require('../scripts/generated-files').checkGenerated(root);
const aboutPage = (findings, page) => findings.filter((f) => String(f).includes(page));

const SKIP = /(^|\/)(test|features|node_modules)\/|^docs\/|\.(png|jpe?g|gif|webp|ico|glb)$/;
function scratchCopy(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'front-page-242-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split('\0').filter((f) => f && !SKIP.test(f));
  for (const f of files) {
    const from = path.join(ROOT, f);
    if (!fs.existsSync(from) || !fs.statSync(from).isFile()) continue;
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.copyFileSync(from, path.join(dir, f));
  }
  return dir;
}
const read = (root, rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const writeFile = (root, rel, text) => fs.writeFileSync(path.join(root, rel), text);

test('#242 the generated rule: the committed pages match the generated ones in this checkout', () => {
  const findings = checkGenerated(ROOT);
  assert.deepEqual([...aboutPage(findings, DESKTOP), ...aboutPage(findings, WEB)], []);
});

test('#242 the generated rule fails when a committed page differs from the generated one, naming the page', (t) => {
  const dir = scratchCopy(t);
  assert.deepEqual(aboutPage(checkGenerated(dir), DESKTOP), [], 'an untouched copy has no finding about the page');
  const html = read(dir, DESKTOP);
  const line = html.split('\n').find((l) => l.includes('<script src="') && l.includes('toast.js'));
  assert.equal(typeof line, 'string', 'the page lists toast.js');
  writeFile(dir, DESKTOP, html.replace(`${line}\n`, ''));
  assert.equal(aboutPage(checkGenerated(dir), DESKTOP).length > 0, true, 'a page without toast.js is not reported');
});

// a scratch root with an apps/desktop/renderer/ page folder and a fronts/modules.json
function pageRoot(t, files, modules) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'front-page-map-242-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, 'apps/desktop/renderer', rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, 'apps/desktop/renderer', rel), text);
  }
  fs.mkdirSync(path.join(dir, 'fronts'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'fronts/modules.json'), JSON.stringify({ screen_layer: 4, modules }));
  return dir;
}
const rendererAssets = (root) => require('../scripts/front-page').rendererAssets(root, '.js', 'apps/desktop');

test('#242 the generator lists the page files when each is in exactly one module', (t) => {
  const dir = pageRoot(t, { 'app.js': '// app\n', 'views/a/a.js': '// a\n' }, {
    'shell/frame': { layer: 2, files: ['apps/desktop/renderer/*.js'] },
    'x/a': { layer: 4, files: ['apps/desktop/renderer/views/a/**'] },
  });
  assert.deepEqual(rendererAssets(dir), ['app.js', 'views/a/a.js']);
});

test('#242 the generator refuses a page file in two modules, naming the file and both modules', (t) => {
  const dir = pageRoot(t, { 'app.js': '// app\n', 'views/a/a.js': '// a\n' }, {
    'shell/frame': { layer: 2, files: ['apps/desktop/renderer/**'] },
    'x/a': { layer: 4, files: ['apps/desktop/renderer/views/a/**'] },
  });
  assert.throws(() => rendererAssets(dir), (err) => /views\/a\/a\.js/.test(err.message) && /shell\/frame/.test(err.message) && /x\/a/.test(err.message));
});

test('#242 the generator refuses a page file in no module, naming it', (t) => {
  const dir = pageRoot(t, { 'app.js': '// app\n', 'views/a/a.js': '// a\n' }, {
    'shell/frame': { layer: 2, files: ['apps/desktop/renderer/*.js'] },
  });
  assert.throws(() => rendererAssets(dir), /views\/a\/a\.js is in no module/);
});

test('#242 the front-modules rule reports a map with no screen_layer, or one outside 1 to 5', (t) => {
  const dir = scratchCopy(t);
  const { checkFrontModules } = require('../scripts/front-modules');
  const about = () => checkFrontModules(dir).filter((f) => /screen_layer/.test(f.message));
  assert.deepEqual(about(), [], 'the checkout\'s map has a valid screen_layer');
  const map = JSON.parse(read(dir, 'fronts/modules.json'));
  for (const bad of [undefined, 0, 6, 2.5]) {
    if (bad === undefined) delete map.screen_layer; else map.screen_layer = bad;
    writeFile(dir, 'fronts/modules.json', `${JSON.stringify(map, null, 2)}\n`);
    assert.equal(about().length, 1, `screen_layer ${bad} not reported`);
  }
});

test('#242 the page lists follow fronts/modules.json: a module taken out of the map no longer matches the committed page', (t) => {
  const dir = scratchCopy(t);
  const map = JSON.parse(read(dir, 'fronts/modules.json'));
  assert.equal(Boolean(map.modules['build/releases']), true);
  delete map.modules['build/releases'];
  writeFile(dir, 'fronts/modules.json', `${JSON.stringify(map, null, 2)}\n`);
  // the generator either leaves the module's scripts out (the committed page is then stale) or refuses
  // the files no module holds; both are a finding of the generated rule about the page or the module
  let findings;
  try {
    findings = checkGenerated(dir).map(String);
  } catch (err) {
    findings = [String(err && err.message)];
  }
  const about = findings.filter((f) => f.includes('index.html') || /build\/releases|views\/releases/.test(f));
  assert.equal(about.length > 0, true, `no finding about the page: ${findings.join(' | ')}`);
});
