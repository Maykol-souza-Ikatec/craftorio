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
