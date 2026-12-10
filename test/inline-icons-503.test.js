// #503: no screen draws its own icon. An inline `<svg` in a screen file (fronts/*/views/**/*.js), a
// top-level UI kit file (packages/ui-kit/*.js), a kit view (packages/ui-kit/views/**/*.js) or a shared
// renderer file (packages/shared/*.js) is a finding (test folders are not screen files) of `npm run check` (rule `inline-icons`) naming
// the file and line and pointing at the kit's icons (packages/ui-kit/icons.js); icons.js itself and the
// listed illustrations (ILLUSTRATIONS) may draw one. Only .js files are checked; text that merely names
// SVG ('image/svg+xml', a .svg file) is no finding. Also: this repository passes, and the docs say icons
// come only from the kit (packages/ui-kit/AGENTS.md, skills/ui-conventions/SKILL.md).
// Seam: scripts/inline-icons.js { ILLUSTRATIONS, checkInlineIcons } and scripts/check.js { RULES }.
// The module is created by the change: it is loaded inside each test (tests first). Scratch trees are temp
// folders.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const load = () => require('../scripts/inline-icons.js');
const loadCheck = () => require('../scripts/check.js');

const SVG = '<svg viewBox="0 0 16 16"><path d="M1 1"/></svg>';

// A scratch tree: { 'fronts/x/views/a/page.js': 'content', ... }.
function tree(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inline-icons-503-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  for (const [rel, content] of Object.entries(files)) {
    const file = path.join(dir, ...rel.split('/'));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  return dir;
}

const where = (problems) => problems.map((p) => `${p.file}:${p.line}`);

test('#503 an inline <svg> in a screen file is a finding with its file, line and the kit icons to use', (t) => {
  const { checkInlineIcons } = load();
  const root = tree(t, { 'fronts/x/views/a/page.js': `// a screen\n'use strict';\nconst s = '${SVG}';\n` });
  const problems = checkInlineIcons(root);
  assert.deepEqual(where(problems), ['fronts/x/views/a/page.js:3']);
  assert.match(String(problems[0].message), /icons\.js/);
});

test('#503 the kit icon set packages/ui-kit/icons.js may draw <svg>', (t) => {
  const { checkInlineIcons } = load();
  const root = tree(t, { 'packages/ui-kit/icons.js': `const OPEN = '<svg class="ui-icon">';\n` });
  assert.deepEqual(where(checkInlineIcons(root)), []);
});

test('#503 a top-level UI kit file other than icons.js with an inline <svg> is a finding', (t) => {
  const { checkInlineIcons } = load();
  const root = tree(t, { 'packages/ui-kit/menu.js': `const x = 1;\nconst s = '${SVG}';\n` });
  assert.deepEqual(where(checkInlineIcons(root)), ['packages/ui-kit/menu.js:2']);
});

test('#503 a UI kit view (packages/ui-kit/views/**) with an inline <svg> is a finding', (t) => {
  const { checkInlineIcons } = load();
  const root = tree(t, { 'packages/ui-kit/views/settings/panel.js': `const s = '${SVG}';\n` });
  assert.deepEqual(where(checkInlineIcons(root)), ['packages/ui-kit/views/settings/panel.js:1']);
});

test('#503 a shared renderer file (packages/shared/*.js) with an inline <svg> is a finding', (t) => {
  const { checkInlineIcons } = load();
  const root = tree(t, { 'packages/shared/pr-card.js': `const a = 1;\nconst icon = () => '${SVG}';\n` });
  assert.deepEqual(where(checkInlineIcons(root)), ['packages/shared/pr-card.js:2']);
});

test('#503 test files are not screen files: an <svg> fixture under a test folder is no finding', (t) => {
  const { checkInlineIcons } = load();
  const root = tree(t, {
    'packages/ui-kit/test/frame/nav.test.js': `const MOON = '${SVG}';\n`,
    'packages/shared/test/pr-card.test.js': `const s = '${SVG}';\n`,
  });
  assert.deepEqual(where(checkInlineIcons(root)), []);
});

test('#503 a listed illustration may draw an <svg>', (t) => {
  const { ILLUSTRATIONS, checkInlineIcons } = load();
  if (!ILLUSTRATIONS.length) { t.skip('no illustration listed'); return; }
  const root = tree(t, { [ILLUSTRATIONS[0]]: `const art = '${SVG}';\n` });
  assert.deepEqual(where(checkInlineIcons(root)), []);
});

test('#503 ILLUSTRATIONS is sorted, without duplicates, and each listed file exists here', () => {
  const { ILLUSTRATIONS } = load();
  const list = [...ILLUSTRATIONS];
  assert.deepEqual(list, [...new Set(list)].sort());
  assert.deepEqual(list.filter((f) => f.includes('\\') || !fs.existsSync(path.join(ROOT, ...f.split('/')))), []);
});

test('#503 text that only names SVG (a MIME type, a .svg file) is no finding', (t) => {
  const { checkInlineIcons } = load();
  const root = tree(t, {
    'fronts/x/views/a/page.js': "const type = 'image/svg+xml';\nconst logo = 'logo.svg';\nconst img = '<img src=\"a.svg\">';\n",
  });
  assert.deepEqual(where(checkInlineIcons(root)), []);
});

test('#503 only .js files are checked: a .css or .md file with <svg> under a views folder is no finding', (t) => {
  const { checkInlineIcons } = load();
  const root = tree(t, {
    'fronts/x/views/a/page.css': `.a { background: url('data:image/svg+xml,${SVG}'); }\n`,
    'fronts/x/views/a/notes.md': `${SVG}\n`,
  });
  assert.deepEqual(where(checkInlineIcons(root)), []);
});

test('#503 two inline <svg> in one file are two findings, each with its line', (t) => {
  const { checkInlineIcons } = load();
  const root = tree(t, { 'fronts/x/views/a/page.js': `const a = 1;\nconst s = '${SVG}';\nconst b = 2;\nconst u = '${SVG}';\n` });
  assert.deepEqual(where(checkInlineIcons(root)).sort(), ['fronts/x/views/a/page.js:2', 'fronts/x/views/a/page.js:4']);
});

test('#503 npm run check has the inline-icons rule', () => {
  load();
  const { RULES } = loadCheck();
  assert.equal(RULES.some(([name]) => name === 'inline-icons'), true);
});

test('#503 this repository draws no inline icon outside the kit', () => {
  const { checkInlineIcons } = load();
  const problems = checkInlineIcons(ROOT);
  assert.deepEqual(problems.map((p) => `${p.file}:${p.line}`), []);
});

test('#503 the docs say icons come only from the kit (icons.js, copied from Lucide)', () => {
  const docs = ['packages/ui-kit/AGENTS.md', 'skills/ui-conventions/SKILL.md'];
  const missing = docs.flatMap((d) => {
    const text = fs.readFileSync(path.join(ROOT, ...d.split('/')), 'utf8');
    return ['icons.js', 'Lucide'].filter((w) => !text.includes(w)).map((w) => `${d}: ${w}`);
  });
  assert.deepEqual(missing, []);
});
