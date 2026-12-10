// The pages' generated lists (#152, #242): each app's index.html (apps/desktop, apps/web), its
// stylesheets and scripts between `<!-- generated:styles -->` / `<!-- generated:scripts -->` markers,
// written from the app's composition (`<app>/composition.js`, the fronts it ships;
// scripts/source-tree.js): adding a screen or a module adds files, never a hand-edited line. Committed
// (the page loads it as is); `npm run docs` writes it (scripts/docs.js), `--check` fails when stale.
// Order, per list: the pure modules of packages/shared/ (scripts, `<relative path>/<file>`, #345; its
// subfolders first, each folder's index.js after its other files, #351), then the files whose header
// has `load: early` (any layer), then the UI kit (packages/ui-kit: app.js first, its other root files,
// its views/<view>/), then each front of the composition in order (fronts/<id>/views/<view>/), then
// the app's own page files, each group sorted by path; `load: after <file> [<file>…]` in a header puts
// a file after the ones it needs as it loads (a file of the same layer, else of the kit). A reason may
// follow in parentheses. Vendor files (node_modules) stay hand-kept outside the markers. Paths are
// relative to the page.
// #242 the set of files still comes from the composition's folders above; the module map
// (fronts/modules.json) must hold each of them in exactly one module, else the generator throws naming
// the file (a file the map leaves out never reaches the page unseen), and a file the map lists outside
// those folders is not added. The order above is kept byte for byte. `npm run check`'s `generated` rule (scripts/generated-files.js)
// fails when a committed page differs from the generated one; renderer-app-harness.js loads a page test's
// modules from the same map.
// scripts/docs.js re-exports pageApps, pageLayers, loadRule, rendererAssets and renderIndexHtml; the
// header reader and the marker rewriter stay there (required as each call runs: docs.js requires this file).

const fs = require('fs');
const path = require('path');
const {
  appPages,
  composition,
  frontModules,
  frontModulesOf,
  uiKit,
  viewsOf,
  workspaces,
} = require('./source-tree');

const ROOT = path.join(__dirname, '..');
const posix = (p) => p.split(path.sep).join('/');
const read = (root, rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
// scripts/docs.js's headerOf and renderSections, required on use (docs.js requires this file)
const docs = () => require('./docs');

// The apps whose page is generated: those with a page folder (scripts/source-tree.js appPages, the one
// place that knows the page folder's name) holding an index.html.
const pageApps = (root) => appPages(root).filter((a) => fs.existsSync(path.join(root, ...a.page.split('/'), 'index.html'))).map((a) => a.app);
const DEFAULT_APP = 'apps/desktop';
const indexHtmlOf = (root, app) => `${composition(root, app).page}/index.html`;
// The shared package's folder (path from root, with /): the workspace named @craftorio/shared
// (scripts/source-tree.js), so index.html's <script> paths follow the package wherever it lives.
const SHARED_PACKAGE = '@craftorio/shared';
function sharedDir(root) {
  const w = workspaces(root).find((x) => x.name === SHARED_PACKAGE);
  if (w) return w.dir;
  return fs.existsSync(path.join(root, 'packages', 'shared')) ? 'packages/shared' : null;
}
const RENDERER_MAIN = 'app.js';

// The `load:` line of a file's header: { early, after: [paths relative to the file's own layer] }.
function loadRule(text, file) {
  const m = /^\s*load:\s*([^(\n]*?)\s*(?:\(.*\))?\s*$/m.exec(docs().headerOf(text));
  if (!m) return { early: false, after: [] };
  const [kind, ...files] = m[1].split(/\s+/);
  if (kind === 'early' && !files.length) return { early: true, after: [] };
  if (kind === 'after' && files.length) return { early: false, after: files };
  throw new Error(`${file}: unknown load rule "load: ${m[1]}" (use \`load: early\` or \`load: after <file> …\`).`);
}

// The page files of one layer (the UI kit, a front, the app's own renderer folder): its root files,
// then its views/<view>/ files, each sorted by path; nothing deeper (run3d/, city3d/, test/ are not page files).
function layerFiles(root, dir, ext) {
  const abs = path.join(root, dir);
  if (!fs.existsSync(abs)) return [];
  const filesIn = (rel) => fs.readdirSync(path.join(abs, rel), { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith(ext)).map((e) => posix(path.join(rel, e.name))).sort();
  const views = viewsOf(root, dir).flatMap((v) => filesIn(path.join('views', v)));
  return [...filesIn('.'), ...views];
}

// The layers of an app's page, in load order: the UI kit (packages/ui-kit, when installed), the
// fronts its composition names (scripts/source-tree.js composition), then the app's own page folder
// (`<app>/renderer/`: index.html and the files only that app has, e.g. the browser's api-http.js).
// Each: { id, dir, prefix (from the page folder to the layer, '' for the page itself), kit }.
function pageLayers(root, app = DEFAULT_APP) {
  const { page, fronts: list } = composition(root, app);
  const kit = uiKit(root);
  const layers = [
    ...(kit ? [{ id: 'ui-kit', dir: kit.dir, kit: true }] : []),
    ...list.map((f) => ({ id: f.id, dir: f.dir, kit: false })),
    { id: 'app', dir: page, kit: false },
  ];
  return layers.map((l) => ({ ...l, prefix: l.dir === page ? '' : `${posix(path.relative(path.join(root, page), path.join(root, l.dir)))}/` }));
}

// The page's own files with extension `ext` ('.js' or '.css'), as paths relative to its index.html,
// in load order (see the header): the shared package's pure modules (scripts), then the files whose
// header has `load: early` (any layer), then the kit's app.js, then the kit's other root files, the
// kit's views, each front's files in the composition's order, and the app's own files last; a
// `load: after <file> …` names a file of the same layer, else one of the UI kit (which loads before
// every front); every group in path order, a file moved down only until what it names is placed.
function rendererAssets(root, ext, app = DEFAULT_APP) {
  const layers = pageLayers(root, app);
  const kitLayer = layers.find((l) => l.kit) || null;
  const items = layers.flatMap((layer) => layerFiles(root, layer.dir, ext).map((file) => ({ layer, file, key: `${layer.dir}/${file}`, out: `${layer.prefix}${file}` })));
  // the shell's files live where app.js is: the kit, or the page folder itself while the kit is empty
  const shell = items.find((it) => it.file === RENDERER_MAIN)?.layer || kitLayer || layers[layers.length - 1];
  const byKey = new Map(items.map((it) => [it.key, it]));
  for (const it of items) {
    it.rule = loadRule(read(root, it.key), it.key);
    it.deps = it.rule.after.map((dep) => {
      const own = byKey.get(`${it.layer.dir}/${dep}`);
      const kit = kitLayer && byKey.get(`${kitLayer.dir}/${dep}`);
      if (!own && !kit) throw new Error(`${it.key}: "load: after ${dep}" names no file of ${it.layer.dir}/${kitLayer && kitLayer !== it.layer ? ` or of ${kitLayer.dir}/` : ''}.`);
      return (own || kit).key;
    });
  }
  const isView = (it) => it.file.startsWith('views/');
  const groups = [
    items.filter((it) => it.rule.early),
    items.filter((it) => it.layer === shell && it.file === RENDERER_MAIN && !it.rule.early),
    items.filter((it) => it.layer === shell && !isView(it) && it.file !== RENDERER_MAIN && !it.rule.early),
    items.filter((it) => it.layer === shell && isView(it) && !it.rule.early),
    ...layers.filter((l) => l !== shell).map((l) => items.filter((it) => it.layer === l && !it.rule.early)),
  ];
  const placed = [];
  const done = new Set();
  for (const group of groups) {
    const left = [...group];
    while (left.length) {
      const i = left.findIndex((it) => it.deps.every((dep) => done.has(dep)));
      if (i < 0) throw new Error(`${app}: the load: after rules of ${left.map((it) => it.key).join(', ')} name a later file or form a cycle.`);
      const [it] = left.splice(i, 1);
      placed.push(it.out);
      done.add(it.key);
    }
  }
  // the pure modules of the shared package first: they need nothing as they load, the page's files read them
  const pageDir = composition(root, app).page;
  const sharedRel = sharedDir(root);
  const shared = ext === '.js' && sharedRel && fs.existsSync(path.join(root, sharedRel)) ? sharedScripts(path.join(root, sharedRel), ext, posix(path.relative(path.join(root, pageDir), path.join(root, sharedRel)))) : [];
  const assets = [...shared, ...placed];
  checkInModules(root, pageDir, assets);
  return assets;
}

// #242 every file of the page belongs to exactly one module of fronts/modules.json (the page is written
// from the map): a file in none or in two throws, naming it. No map (a scratch root): no check.
function checkInModules(root, pageDir, assets) {
  const map = frontModules(root);
  if (!map) return;
  for (const src of assets) {
    const file = path.posix.normalize(path.posix.join(posix(pageDir), src));
    const owners = frontModulesOf(map, file);
    if (owners.length !== 1) throw new Error(`${file} is in ${owners.length ? `${owners.length} modules (${owners.join(', ')})` : 'no module'} of fronts/modules.json: the page loads only the modules' files; put it in one module (docs/agents/renderer/loading-and-composition.md), then run \`npm run docs\`.`);
  }
}

// The scripts of the shared package, as `<prefix>/<file>` paths relative to index.html: its subfolders
// first (e.g. platforms/, #351: the adapters, then the folder's index.js, which reads them as it loads),
// then its own files, each sorted by name. Its test/ folder is not loaded.
function sharedScripts(sharedAbs, ext, prefix) {
  const entries = fs.readdirSync(sharedAbs, { withFileTypes: true });
  const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile() && e.name.endsWith(ext)).map((e) => e.name).sort();
  const indexLast = (names) => [...names.filter((n) => n !== `index${ext}`), ...names.filter((n) => n === `index${ext}`)];
  const nested = entries.filter((e) => e.isDirectory() && !['node_modules', 'test'].includes(e.name)).map((e) => e.name).sort()
    .flatMap((d) => indexLast(files(path.join(sharedAbs, d))).map((n) => `${prefix}/${d}/${n}`));
  return [...nested, ...files(sharedAbs).map((n) => `${prefix}/${n}`)];
}

const ASSET_SECTIONS = {
  styles: (root, app) => rendererAssets(root, '.css', app).map((f) => `  <link rel="stylesheet" href="${f}" />`).join('\n'),
  scripts: (root, app) => rendererAssets(root, '.js', app).map((f) => `  <script src="${f}"></script>`).join('\n'),
};

// An app's index.html with its generated stylesheet and script lists replaced (the markers stay).
function renderIndexHtml(text, root = ROOT, app = DEFAULT_APP) {
  const sections = Object.fromEntries(Object.entries(ASSET_SECTIONS).map(([name, build]) => [name, () => build(root, app)]));
  return docs().renderSections(text, sections, indexHtmlOf(root, app));
}

// The problems of the committed pages (scripts/generated-files.js checkGenerated; scripts/docs.js
// checkDocs for `npm run docs -- --check`): one per app whose lists are stale
// or whose `load:` rules fail.
function checkPages(root = ROOT) {
  const problems = [];
  for (const app of pageApps(root)) {
    const html = read(root, indexHtmlOf(root, app));
    try {
      if (renderIndexHtml(html, root, app) !== html) problems.push(`${indexHtmlOf(root, app)}'s script and style lists are out of date: run \`npm run docs\` and commit it.`);
    } catch (err) { problems.push(err.message); }
  }
  return problems;
}

// Writes every app's index.html with its lists generated (scripts/docs.js main, `npm run docs`).
function writePages(root = ROOT) {
  for (const app of pageApps(root)) fs.writeFileSync(path.join(root, indexHtmlOf(root, app)), renderIndexHtml(read(root, indexHtmlOf(root, app)), root, app));
}

module.exports = {
  checkPages,
  indexHtmlOf,
  loadRule,
  pageApps,
  pageLayers,
  rendererAssets,
  renderIndexHtml,
  writePages,
};
