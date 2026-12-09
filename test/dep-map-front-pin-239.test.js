// Characterization of scripts/dep-map.js, scripts/source-tree.js and scripts/check.js before the
// front module map (#239): the report's sections and what it says about the fronts today (areas of
// the front files, the screens' channels, the script globals a front shares through the page), the
// CLI and its --json edges, the front files source-tree lists from a fixture tree, the order the
// check rules run in, and the two pages' script lists. Pins what the code does now, not what the
// module map will add.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const depMap = () => require('../scripts/dep-map.js');
const sourceTree = () => require('../scripts/source-tree.js');
const check = () => require('../scripts/check.js');

let cached;
// report() reads the whole checkout: computed once for the file
const report = () => (cached ??= depMap().report());

// the lines of a `## ` section of the report, without its header and the blank lines
function section(text, header) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.startsWith(`## ${header}`));
  assert.notEqual(start, -1, `section "${header}" missing`);
  const out = [];
  for (const l of lines.slice(start + 1)) {
    if (l.startsWith('## ')) break;
    if (l.trim()) out.push(l);
  }
  return { header: lines[start], lines: out };
}

function tree(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dep-map-pin-239-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [file, text] of Object.entries(files)) {
    const abs = path.join(dir, ...file.split('/'));
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, text);
  }
  return dir;
}

test('#239 pin: dep-map exports report, area and the global-use edges (#240) only', () => {
  assert.deepEqual(Object.keys(depMap()).sort(), ['area', 'globalUseEdges', 'report']);
});

test('#239 pin: area() of the front source files', () => {
  const { area } = depMap();
  const cases = {
    'fronts/build/views/run/run.js': 'front:build',
    'fronts/build/build-home.js': 'front:build',
    'fronts/ai/ai-home.js': 'front:ai',
    'fronts/analyser/city3d/x.js': 'front:analyser',
    'fronts/plan/views/docs/docs.js': 'front:plan',
    'packages/ui-kit/app.js': 'kit',
    'packages/ui-kit/views/settings/settings.js': 'kit',
    'packages/shared/i18n.js': 'shared',
    'packages/contract/contract.js': 'src-root',
    'apps/desktop/renderer/index.js': 'renderer',
    'apps/web/renderer/api-http.js': 'src-root',
    'apps/desktop/host/main.js': 'host',
    'packages/engine/service/x.js': 'service',
    'scripts/x.js': 'src-root',
  };
  for (const [file, expected] of Object.entries(cases)) assert.equal(area(path.join(ROOT, file)), expected, file);
});

test('#239 pin: the report has its sections in this order', () => {
  const headers = report().text.split('\n').filter((l) => l.startsWith('## ')).map((l) => l.replace(/:.*$/, '').replace(/ \(.*$/, ''));
  assert.deepEqual(headers, [
    '## require() edges between areas',
    '## loose files',
    '## loose files the engine side',
    '## loose files only the host side',
    '## engine/ requiring loose files',
    '## shared/ requiring outside shared/',
    '## service/ requiring renderer/ or main.js',
    '## channels',
    '## channel file [the package that holds it] -> the views that call it',
    '## channel files called from more than one front',
    "## a front's channel files called from outside the front",
    '## channel files by package',
    '## script globals a front defines that another layer uses',
  ]);
});

test('#239 pin: report() is deterministic and its edges are repository-relative .js pairs', () => {
  const a = report();
  const b = depMap().report();
  assert.equal(a.text, b.text);
  assert.deepEqual(a.edges, b.edges);
  assert.ok(a.edges.length > 0);
  for (const [from, to] of a.edges) {
    assert.match(from, /^[^/\\][^\\]*\.js$/, from);
    assert.match(to, /^[^/\\][^\\]*\.js$/, to);
    assert.equal(fs.existsSync(path.join(ROOT, from)), true, from);
    assert.equal(fs.existsSync(path.join(ROOT, to)), true, to);
  }
});

test('#239 pin: front and kit files require only shared/ across areas', () => {
  const { lines } = section(report().text, 'require() edges between areas');
  const front = lines.filter((l) => /^(front:[a-z]+|kit):/.test(l));
  assert.deepEqual(front.map((l) => l.split(':').slice(0, -1).join(':')).sort(), ['front:ai', 'front:build', 'front:plan', 'kit']);
  for (const l of front) assert.match(l, /: shared=\d+$/, l);
});

test('#239 pin: the page loose files are listed on the host side', () => {
  const { header, lines } = section(report().text, 'loose files only the host side');
  assert.match(header, /requires: 5$/);
  assert.deepEqual(lines, ['api-http composition index node-globals page-globals']);
});

test('#239 pin: channels per screen: one line per view and per front home', () => {
  const { header, lines } = section(report().text, 'channels');
  assert.match(header, /^## channels: \d+; per view/);
  const views = lines.map((l) => l.match(/^(\S+) \[([^\]]+)\]/)).map((m) => `${m[1]} ${m[2]}`);
  // the fronts' root files (<front>-home.js) count as one screen `<front>/*`; the kit's screens are `shell`
  for (const v of ['ai/* ai', 'build/* build', 'plan/* plan', 'settings shell', 'dashboard shell', 'run build', 'project analyser', 'docs plan', 'agents ai']) {
    assert.ok(views.includes(v), v);
  }
  assert.equal(views.some((v) => v.startsWith('analyser/*')), false);
  assert.deepEqual(views, [...views].sort((a, b) => a.split(' ')[0].localeCompare(b.split(' ')[0])));
});

test('#239 pin: script globals a front shares: header count, no kit global, never its own front', () => {
  const { header, lines } = section(report().text, 'script globals a front defines');
  const n = Number(header.match(/page\): (\d+)$/)[1]);
  assert.equal(lines.length, n);
  assert.ok(n > 0);
  for (const l of lines) {
    const m = l.match(/^(\S+) \[([^\]]+)\]\s+used by (.+)$/);
    assert.ok(m, l);
    assert.notEqual(m[2], 'shell', l);
    assert.equal(m[3].split(' ').includes(m[2]), false, l);
  }
  // facts (build) is the most shared one today
  assert.ok(lines.some((l) => /^facts \[build\]\s+used by ai analyser plan shell$/.test(l)));
});

test('#239 pin: the CLI prints the report and --json writes the edges', (t) => {
  const dir = tree(t, {});
  const out = path.join(dir, 'edges.json');
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'dep-map.js'), '--json', out], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, `${report().text}\n`);
  const raw = fs.readFileSync(out, 'utf8');
  assert.deepEqual(JSON.parse(raw), report().edges);
  assert.equal(raw, JSON.stringify(report().edges, null, 1));
});

test('#239 pin: source-tree lists front sources, without tests, features or non-.js files', (t) => {
  const root = tree(t, {
    'package.json': JSON.stringify({ name: 'fixture', workspaces: ['packages/*', 'fronts/*', 'apps/*'] }),
    'packages/ui-kit/package.json': JSON.stringify({ name: '@craftorio/ui-kit' }),
    'packages/ui-kit/app.js': 'window.App = {};\n',
    'packages/ui-kit/style.css': 'body {}\n',
    'packages/ui-kit/views/settings/settings.js': 'function showSettings() {}\n',
    'packages/shared/package.json': JSON.stringify({ name: '@craftorio/shared' }),
    'packages/shared/i18n.js': 'module.exports = {};\n',
    'packages/shared/i18n/en.json': '{}\n',
    'fronts/demo/package.json': JSON.stringify({ name: '@craftorio/front-demo', craftorio: { front: 'demo' } }),
    'fronts/demo/demo-home.js': 'const demoHome = 1;\n',
    'fronts/demo/views/board/board.js': 'window.showBoard = () => api.listBoard();\n',
    'fronts/demo/test/board.test.js': '',
    'fronts/demo/features/x.js': '',
    'apps/desktop/package.json': JSON.stringify({ name: '@craftorio/desktop' }),
    'apps/desktop/renderer/index.js': '',
    'apps/desktop/renderer/index.html': '<script src="x.js"></script>\n',
  });
  const st = sourceTree();
  assert.deepEqual(st.sourceFiles(root), [
    'apps/desktop/renderer/index.js',
    'fronts/demo/demo-home.js',
    'fronts/demo/views/board/board.js',
    'packages/shared/i18n.js',
    'packages/ui-kit/app.js',
    'packages/ui-kit/views/settings/settings.js',
  ]);
  assert.deepEqual(st.fronts(root).map((f) => `${f.id} ${f.dir}`), ['demo fronts/demo']);
  assert.equal(st.uiKit(root).dir, 'packages/ui-kit');
  assert.deepEqual(st.viewsOf(root, 'fronts/demo'), ['board']);
  assert.deepEqual(st.sourceFiles(root, { match: /\.(css|json)$/ }).filter((f) => !f.endsWith('package.json')), [
    'packages/shared/i18n/en.json',
    'packages/ui-kit/style.css',
  ]);
});

test('#239 pin: check rules keep their relative order', () => {
  const names = check().RULES.map(([n]) => n);
  const known = ['lint:lists', 'layers', 'module-cycle', 'file-size', 'code-health', 'decisions', 'docs', 'oracle-capabilities', 'workflows', 'test-fixtures', 'test-owners', 'module-map', 'generated', 'e2e-suites', 'e2e-budget', 'e2e-screen-files', 'typecheck'];
  assert.deepEqual(names.filter((n) => known.includes(n)), known);
});

test('#239 pin: the desktop and web pages load the same front scripts in the same order', () => {
  const scripts = (app) => [...fs.readFileSync(path.join(ROOT, 'apps', app, 'renderer', 'index.html'), 'utf8').matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  const desktop = scripts('desktop');
  const web = scripts('web');
  assert.ok(desktop.length > 200);
  const onlyWeb = web.filter((s) => !desktop.includes(s));
  const onlyDesktop = desktop.filter((s) => !web.includes(s));
  assert.deepEqual({ onlyWeb, onlyDesktop }, { onlyWeb: ['api-http.js'], onlyDesktop: [] });
  assert.deepEqual(web.filter((s) => desktop.includes(s)), desktop);
});
