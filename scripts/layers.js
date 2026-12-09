// Layering rules (issue #345): the areas of the sources (the workspaces, scripts/source-tree.js; a `src/`
// tree with the same folders is read the same way)
// and the directions they may require each other.
// From the bottom: shared (packages/shared/, pure dual-load modules) requires nothing of the app; the
// low-level utilities (ENGINE_ROOT_UTILITIES) only shared; the engine those two; the domain modules
// (packages/engine/domains/<name>/, phase 1 of docs/reorganisation-study-2026-10.md; a loose file at the root of
// src/ counted as one too) the engine too; the service all of these; the desktop entry and the server what is below
// them; the renderer only shared, and nothing else requires it. The desktop entry is apps/desktop/host/ (phase 1
// of docs/reorganisation-study-2026-10.md): the Electron host, required by nothing else.
// Every relative `require` of every source file is read, and every `require` of a workspace package
// (`@craftorio/shared/…`, resolved to its file), lazy ones (inside a function) included, comments skipped
// (the graph and its cycles: scripts/require-graph.js). A require is allowed when AREAS lets the requiring area reach the
// required one, or when EXCEPTIONS lists it with its reason. The exceptions may only shrink: one
// that no file has any more fails ('leave-list') until it leaves the list. A require cycle fails
// too, however its requires are written. Where a new module goes: docs/agents/code-map.md
// ("Where a new module goes"). Checked by test/layers-345.test.js.
//
// The module entries and the deep-import ratchet (issue #176): see DEEP_IMPORTS_FILE below.
//
//   node scripts/layers.js             report, exit 1 when a require breaks the rules
//   node scripts/layers.js --modules   each engine module's entry, deep imports in and checked files

const fs = require('fs');
const path = require('path');
const { cycles, requireGraph } = require('./require-graph');
const {
  frontEngineDirs,
  fronts,
  sourceFiles,
  uiKit,
} = require('./source-tree');

const ROOT = path.join(__dirname, '..');

// The low-level utilities the engine may require: domain files that require nothing but each other
// and packages/shared/ (area `utility`). A domain file that needs more is a domain module (area `root`).
const ENGINE_ROOT_UTILITIES = [
  'packages/engine/domains/workspace/legacy-env.js',
  'packages/engine/domains/cli/cli-config-dirs.js',
  'packages/engine/domains/cli/cli-models-cache.js',
  'packages/engine/domains/evidence/coverage-summary.js',
  'packages/engine/domains/evidence/evidence.js',
  'packages/engine/domains/evidence/result-summary.js',
  'packages/engine/domains/local/local-preview.js',
  'packages/engine/domains/machine/install-commands.js',
  'packages/engine/domains/machine/machine-profile.js',
  'packages/engine/domains/machine/platform-paths.js',
  'packages/engine/domains/machine/pool.js',
  'packages/engine/domains/machine/shell.js',
  'packages/engine/domains/machine/tool-download.js',
  'packages/engine/domains/project/lock-entries.js',
  'packages/engine/domains/project/npm-workspaces.js',
  'packages/engine/domains/run/run-owner.js',
  'packages/engine/domains/security/review-gate.js',
  'packages/engine/domains/security/security-findings.js',
  'packages/engine/domains/security/security-parsers.js',
  'packages/engine/domains/security/security-tools.js',
  'packages/engine/domains/security/security-workflow.js',
  'packages/engine/domains/session/app-sessions.js',
  'packages/engine/domains/session/session-cache.js',
  'packages/engine/domains/workspace/app-root.js',
  'packages/engine/domains/workspace/json-schema.js',
  'packages/engine/domains/workspace/settings.js',
  'packages/engine/domains/workspace/state-file.js',
  'packages/engine/domains/writing/slop-check.js',
];

// area -> the areas it may require (its own included) and what it holds. A file's area: areaOf.
const AREAS = {
  shared: { may: ['shared'], what: 'pure modules both sides use (dual-load: require and a renderer <script>)' },
  utility: { may: ['utility', 'shared'], what: 'the low-level files of ENGINE_ROOT_UTILITIES' },
  engine: { may: ['engine', 'utility', 'shared'], what: 'the workflow engine (packages/engine/engine/)' },
  root: { may: ['root', 'engine', 'utility', 'shared'], what: 'the domain modules (packages/engine/domains/<name>/, and any loose file at the root of src/)' },
  service: { may: ['service', 'root', 'engine', 'utility', 'shared'], what: 'the app\'s operations, no Electron and no transport (packages/engine/service/)' },
  desktop: { may: ['desktop', 'server', 'service', 'root', 'engine', 'utility', 'shared'], what: 'the Electron host (apps/desktop/host/: main.js, the preloads, the windows and their guards)' },
  server: { may: ['server', 'service', 'root', 'utility', 'shared'], what: 'the HTTP server and the control channel (packages/engine/server/, packages/engine/control/)' },
  kit: { may: ['kit', 'shared'], what: 'the UI kit (packages/ui-kit/): the shell, the run kernel and the controls every page starts from' },
  renderer: { may: ['renderer', 'kit', 'shared'], what: 'an app\'s own page files (apps/<app>/renderer/: the desktop page, the browser\'s api-http.js)' },
};
// Phase 3: one area per front (`front:${id}`), which may require the kit and shared, never another
// front, so the layering check tells a front reaching into another one apart (the fronts mostly reach
// each other through script globals, which scripts/dep-map.js lists next to the channel crossings).
// Phase 4 (#590, docs/agents/engine/fronts.md): a front's engine side (`fronts/<id>/engine/`: its channels,
// areas and domains) is the area `front-engine:<id>`, which may require the engine kernel (the
// service's common and schemas, the engine, the domains, the utilities) and shared, never another
// front's engine code and never the UI; nothing requires it (the kernel never requires a front, and
// the front's UI reaches its own engine code only through window.api).
for (const f of fronts(ROOT)) {
  AREAS[`front:${f.id}`] = { may: [`front:${f.id}`, 'kit', 'shared'], what: `the ${f.id} front (${f.dir}/): its screens, their CSS and its Home card` };
  AREAS[`front-engine:${f.id}`] = { may: [`front-engine:${f.id}`, 'service', 'root', 'engine', 'utility', 'shared'], what: `the ${f.id} front's engine side (packages/engine/fronts/${f.id}/, T4): its channels, areas and domain modules` };
}
// a front's engine-side folder (scripts/source-tree.js frontEngineDirs), by the front's folder
const FRONT_ENGINE = Object.fromEntries(frontEngineDirs(ROOT, { all: true }).map((f) => [f.dir, f.engine]));

// The area folders (a workspace's folders, or src/'s before phase 2) and their area (domains: a domain module, or a utility when
// ENGINE_ROOT_UTILITIES lists the file, see areaOf). scripts/dep-map.js reads this list too.
const FOLDERS = { bin: 'server', control: 'server', domains: 'root', engine: 'engine', host: 'desktop', renderer: 'renderer', server: 'server', service: 'service', shared: 'shared' };
// The workspaces (phases 2 and 3 of docs/reorganisation-study-2026-10.md) and their area: a whole package
// (packages/shared; the UI kit is `kit` and each front its own `front:<id>`, both read from
// scripts/source-tree.js so a new front needs no edit here), or its folders by FOLDERS
// (packages/engine/<folder>/, apps/<app>/<folder>/: any app's renderer/ is the `renderer` area).
const PACKAGES = {
  'apps/desktop': null,
  'packages/engine': null,
  'packages/shared': 'shared',
  ...(uiKit(ROOT) ? { [uiKit(ROOT).dir]: 'kit' } : {}),
  ...Object.fromEntries(fronts(ROOT).map((f) => [f.dir, `front:${f.id}`])),
};

// The area of a workspace's file (pkg: its first two path parts, a key of PACKAGES), or null.
function packageAreaOf(file, parts, pkg) {
  // a package's tests and features are not sources; a front's engine folder is its own area (phase 4)
  // the desktop app's composition (the fronts it ships, phase 3) is read by its host (main.js passes it to the service, phase 4)
  if (file === 'apps/desktop/composition.js') return 'desktop';
  if (PACKAGES[pkg]) {
    if (parts[2] === 'test' || parts[2] === 'features') return null;
    if (FRONT_ENGINE[pkg] && file.startsWith(`${FRONT_ENGINE[pkg]}/`)) return `front-engine:${PACKAGES[pkg].slice('front:'.length)}`;
    return PACKAGES[pkg];
  }
  if (parts.length < 4 || parts[2] === 'test') return null;
  // T4: a front's engine side kept in the engine package (packages/engine/fronts/<id>/)
  if (pkg === 'packages/engine' && parts[2] === 'fronts') return parts.length > 4 && AREAS[`front-engine:${parts[3]}`] ? `front-engine:${parts[3]}` : null;
  if (parts[2] === 'domains') return ENGINE_ROOT_UTILITIES.includes(file) ? 'utility' : 'root';
  return FOLDERS[parts[2]] || null;
}

// The area of a file (path from the repository root, with /), or null when no area holds it.
function areaOf(file) {
  const parts = file.split('/');
  const pkg = parts.length > 2 ? `${parts[0]}/${parts[1]}` : null;
  if (pkg && pkg in PACKAGES) return packageAreaOf(file, parts, pkg);
  // any other app (apps/web, phase 3): its page folder is the renderer area; nothing else there requires
  if (parts[0] === 'apps' && parts.length > 3) return FOLDERS[parts[2]] === 'renderer' ? 'renderer' : null;
  if (parts[0] !== 'src' || parts.length < 2) return null;
  if (parts.length === 2 || parts[1] === 'domains') return ENGINE_ROOT_UTILITIES.includes(file) ? 'utility' : 'root';
  return FOLDERS[parts[1]] || null;
}

// Requires the table does not allow, each with why it stays for now. Only remove entries: a new
// direction moves the shared code down instead (docs/agents/code-map.md, "Where a new module goes").
const EXCEPTIONS = [
  { from: 'packages/engine/engine/git-exec.js', to: 'packages/engine/domains/workspace/workspace.js', reason: 'a lazy read of the workspace\'s git credentials (gitAuthArgs) for the engine\'s git commands (moved out of worktree.js, #425)' },
  { from: 'packages/engine/engine/machine-actions.js', to: 'packages/engine/domains/releases/releases.js', reason: 'the real machine adapter (#353) writes the release version (writeReleaseVersion) and pushes and tags the local base for a transition\'s `ship: { tag }` (shipRelease), or only pushes it for a Local run\'s push_main (#861, pushBase re-exported there) and closes the run\'s issues left open after that push (#467, closeLeftOpen re-exported there)' },
  { from: 'packages/engine/engine/machine-actions.js', to: 'packages/engine/domains/security/dependency-guard.js', reason: 'the simulated machine adapter answers a `type: dependency_check` step (#166) with the E2E hook\'s facts through the guard\'s simulatedInputs, next to the Security tab\'s runners' },
  { from: 'packages/engine/engine/machine-actions.js', to: 'packages/engine/domains/security/security-run.js', reason: 'the real machine adapter runs the security tools again for a `type: security_rerun` step (#159) with the Security tab\'s runners (runTool), and the simulated one reads their recorded outputs with the same parsers (recordedRun); security-run.js resolves the CLIs through engine/providers.js' },
  { from: 'packages/engine/engine/run/checkout.js', to: 'packages/engine/domains/security/dependency-guard.js', reason: 'the run\'s dependency install (#166) runs the install scripts the owner allowed at a dependency gate, read from the workspace with installScriptAllowed' },
  { from: 'packages/engine/engine/run/costs.js', to: 'packages/engine/domains/night/night-limits.js', reason: 'the night\'s cost and run limits (#337) are checked at each turn; night-limits.js also reads the night watch\'s log and the run loader' },
  { from: 'packages/engine/engine/run/costs.js', to: 'packages/engine/domains/usage/usage.js', reason: 'the cost limits read the usage ledger of earlier runs (usage.js reads the runs list)' },
  { from: 'packages/engine/engine/run/dependency-check-step.js', to: 'packages/engine/domains/security/dependency-guard.js', reason: 'the dependency_check step (#166) checks the diff\'s packages with the guard and reads the install scripts the owner allowed in the workspace, as security_rerun uses the Security tab\'s runners' },
  { from: 'packages/engine/engine/run/gates.js', to: 'packages/engine/domains/security/dependency-guard.js', reason: 'an approved dependency_gate (#166) remembers each install script it showed, per package and version, in the workspace (allowInstallScript)' },
  { from: 'packages/engine/engine/run/project-map-steps.js', to: 'packages/engine/domains/project/project-map.js', reason: 'the project map\'s machine steps (#372) read the project\'s city with its git facts (packages/engine/domains/project/architecture-facts.js readCity) and save its plan in the workspace (packages/engine/domains/oracle/oracle-architecture.js writePlan), as the Architecture tab\'s channels do' },
  { from: 'packages/engine/engine/run/refactor-proposals-steps.js', to: 'packages/engine/domains/refactor/refactor-proposals-run.js', reason: 'the Refactor proposals workflow\'s machine steps (#378) read the architecture facts and write the Refactor tab\'s proposals, ranking and issues in the workspace, as the Refactor tab\'s channels do' },
  { from: 'packages/engine/engine/run/release-steps.js', to: 'packages/engine/domains/releases/release-city.js', reason: 'the release_version step names the release\'s previous tag (#378, release.yaml\'s previous_version) as the Release city tab does (previousTag)' },
  { from: 'packages/engine/engine/run/release-steps.js', to: 'packages/engine/domains/releases/releases.js', reason: 'the release_version step tells a semver release name from another (releaseSemver) to pick its previous tag (#378) and reads the product the release is of (productOf, #46)' },
  { from: 'packages/engine/engine/run/sessions.js', to: 'packages/engine/domains/agents/skills.js', reason: 'a turn\'s prompt resolves its skills in the workspace and the project (skills.js reads the projects)' },
  { from: 'packages/engine/engine/run/sessions.js', to: 'packages/engine/domains/usage/usage.js', reason: 'totalTokens of the usage module counts a session\'s tokens' },
  { from: 'packages/engine/engine/run/setup.js', to: 'packages/engine/domains/agents/skills.js', reason: 'a run leaves out the agents\' skills that no longer exist (resolveSkill)' },
  { from: 'packages/engine/engine/run/supervision.js', to: 'packages/engine/domains/supervisor/supervisor.js', reason: 'the engine calls the AI supervisor when a step fails; supervisor.js uses the engine\'s providers' },
  { from: 'packages/engine/engine/run/templates.js', to: 'packages/engine/domains/releases/release-flow-templates.js', reason: 'the release_flow_template filter (#285) shows ci.yaml\'s change step the files and secrets of a release-flow template, the same files the Releases screen\'s flow switch applies' },
  { from: 'packages/engine/engine/run/templates.js', to: 'packages/engine/domains/security/dependency-guard.js', reason: 'the dependency_findings, dependency_review and dependency_lines filters (#166) word a dependency_check\'s output for the developer, the reviewer and the gate with the guard\'s lines' },
  { from: 'packages/engine/engine/run/turns.js', to: 'packages/engine/domains/usage/usage.js', reason: 'sessionCost of the usage module prices each turn' },
  { from: 'packages/engine/engine/workflow.js', to: 'packages/engine/domains/agents/skills.js', reason: 'the templates\' skill_dir(name) resolves a skill\'s folder (workspace first, then bundled)' },
];

function allowed(from, to) {
  const area = areaOf(from);
  const target = areaOf(to);
  return !!area && !!target && AREAS[area].may.includes(target);
}

// Why a require breaks the table, in words.
function rule(from, to) {
  const area = areaOf(from);
  const target = areaOf(to);
  if (!area || !target) return `${!area ? from : to} is in no area: add its folder to FOLDERS or PACKAGES of scripts/layers.js`;
  return `the ${area} area may require only ${AREAS[area].may.join(', ')}, not the ${target} area (scripts/layers.js; move the shared code down, or list the exception with its reason)`;
}

// The requires the table forbids and no exception lists: 'forbidden' problems.
function forbiddenProblems(edges, exceptions) {
  const listed = (e) => exceptions.some((x) => x.from === e.from && x.to === e.to);
  return edges
    .filter((e) => !allowed(e.from, e.to) && !listed(e))
    .map((e) => ({ file: e.from, line: e.line, kind: 'forbidden', message: `${e.from}:${e.line} requires ${e.to}: ${rule(e.from, e.to)}` }));
}

// The ratchet: an exception no require needs any more (gone, or the table allows it now) must
// leave the list: 'leave-list' problems, line 0.
function staleExceptionProblems(edges, exceptions) {
  const problems = [];
  for (const x of exceptions) {
    const still = edges.some((e) => e.from === x.from && e.to === x.to);
    if (still && !allowed(x.from, x.to)) continue;
    problems.push({
      file: x.from,
      line: 0,
      kind: 'leave-list',
      message: `${x.from} -> ${x.to} is listed in EXCEPTIONS of scripts/layers.js but ${still ? 'the table allows it now' : 'no such require is left'}: remove it from the list`,
    });
  }
  return problems;
}

// Each require cycle between files: a 'cycle' problem at its first file's require into the cycle.
function cycleProblems(edges) {
  return cycles(edges).map((comp) => {
    const edge = edges.find((e) => e.from === comp[0] && comp.includes(e.to));
    return {
      file: comp[0],
      line: edge ? edge.line : 0,
      kind: 'cycle',
      message: `require cycle between ${comp.join(', ')} (lazy requires included): move what both use into a lower module`,
    };
  });
}

// Module entries (issue #176): each engine module (packages/engine/domains/<name>/) may have one
// typed public entry, its index.js. Once it has one, another module requires the entry only: a
// require of one of its other files from another module is a deep import. The deep imports left
// are counted per pair of modules in DEEP_IMPORTS_FILE (from the root), and a count may only go
// down: a pair over its count fails ('deep-import', naming both files), a pair under it fails until
// the file is lowered ('deep-import-count'), as EXCEPTIONS does.
const DOMAINS_DIR = 'packages/engine/domains';
const DEEP_IMPORTS_FILE = 'scripts/deep-imports.json';

// The module of a source file: its domain folder's name, or its area for a file out of the domains
// (the engine, the service, a front's engine side…); null when no area holds it (tests).
function moduleOf(file) {
  const parts = file.split('/');
  if (file.startsWith(`${DOMAINS_DIR}/`) && parts.length > 4) return parts[3];
  return areaOf(file);
}

// The engine modules: the folders of DOMAINS_DIR, in name order ([] when it is missing).
function domainModules(root) {
  const dir = path.join(root, DOMAINS_DIR);
  return fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort() : [];
}

// The entry file of a module, or null when the module has none (yet).
function entryOf(root, mod) {
  const rel = `${DOMAINS_DIR}/${mod}/index.js`;
  return fs.existsSync(path.join(root, rel)) ? rel : null;
}

// The requires from one module into another module's internal files: [{ from, to, line, pair }],
// pair 'from-module -> to-module'. withEntry: only the modules that have an entry.
function deepImports(root, edges, { withEntry = true } = {}) {
  const entries = {};
  const entry = (mod) => (mod in entries ? entries[mod] : (entries[mod] = entryOf(root, mod)));
  return edges.flatMap((e) => {
    if (!e.to.startsWith(`${DOMAINS_DIR}/`)) return [];
    const fromMod = moduleOf(e.from);
    const toMod = moduleOf(e.to);
    if (!fromMod || !toMod || fromMod === toMod) return [];
    const target = entry(toMod);
    if (e.to === target || (withEntry && !target)) return [];
    return [{ ...e, pair: `${fromMod} -> ${toMod}` }];
  });
}

// The counted deep imports per pair (DEEP_IMPORTS_FILE), {} when the file is missing.
function readDeepImportCounts(root) {
  const file = path.join(root, DEEP_IMPORTS_FILE);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
}

// The deep-import rule and its ratchet: 'deep-import' problems for a pair over its count (each of
// its requires, naming both files), 'deep-import-count' (line 0) for a pair under its count.
function deepImportProblems(root, edges, counts) {
  const byPair = {};
  for (const d of deepImports(root, edges)) (byPair[d.pair] ||= []).push(d);
  const problems = [];
  for (const [pair, list] of Object.entries(byPair)) {
    const allowedCount = counts[pair] || 0;
    if (list.length <= allowedCount) continue;
    for (const d of list) {
      problems.push({
        file: d.from,
        line: d.line,
        kind: 'deep-import',
        message: `${d.from}:${d.line} requires ${d.to}, an internal file of another module: require ${entryOf(root, moduleOf(d.to))} instead (${pair}: ${list.length} deep imports, ${allowedCount} counted in ${DEEP_IMPORTS_FILE})`,
      });
    }
  }
  for (const [pair, allowedCount] of Object.entries(counts)) {
    const now = (byPair[pair] || []).length;
    if (now >= allowedCount) continue;
    problems.push({
      file: DEEP_IMPORTS_FILE,
      line: 0,
      kind: 'deep-import-count',
      message: `${pair} has ${now} deep imports but ${DEEP_IMPORTS_FILE} counts ${allowedCount}: lower its count${now ? '' : ' (remove the pair)'}`,
    });
  }
  return problems;
}

// Problems [{ file, line, kind, message }], kind 'forbidden', 'leave-list', 'cycle', 'deep-import'
// or 'deep-import-count'; [] when clean.
function checkLayers({ root = ROOT, exceptions = EXCEPTIONS } = {}) {
  const edges = requireGraph(root);
  return [
    ...forbiddenProblems(edges, exceptions),
    ...staleExceptionProblems(edges, exceptions),
    ...cycleProblems(edges),
    ...deepImportProblems(root, edges, readDeepImportCounts(root)),
  ];
}

// The modules report (--modules): per engine module, its entry, the deep imports into it from other
// modules, and its files with `// @ts-check`; a module is converted when it has an entry, no other
// module deep-imports it and all its files are checked.
function moduleReport(root = ROOT) {
  const edges = requireGraph(root);
  const deep = deepImports(root, edges, { withEntry: false });
  const mods = domainModules(root);
  // lazy: typecheck.js → code-health.js requires this file
  const { findOptedIn } = require('./typecheck');
  const all = sourceFiles(root);
  const optedIn = new Set(findOptedIn({ root }));
  const modules = mods.map((name) => {
    const files = all.filter((f) => f.startsWith(`${DOMAINS_DIR}/${name}/`));
    const checked = files.filter((f) => optedIn.has(f)).length;
    const deepIn = deep.filter((d) => moduleOf(d.to) === name).length;
    const entry = entryOf(root, name);
    return { name, entry, deepIn, files: files.length, checked, converted: !!entry && deepIn === 0 && checked === files.length };
  });
  return { modules, deepImports: deep.length };
}

module.exports = {
  areaOf,
  AREAS,
  checkLayers,
  DEEP_IMPORTS_FILE,
  domainModules,
  DOMAINS_DIR,
  ENGINE_ROOT_UTILITIES,
  entryOf,
  EXCEPTIONS,
  FOLDERS,
  moduleReport,
  PACKAGES,
  requireGraph,
};

if (require.main === module) {
  if (process.argv.includes('--modules')) {
    const { modules, deepImports: total } = moduleReport();
    for (const m of modules) {
      console.log(`${m.converted ? 'converted' : m.entry ? 'entry    ' : '         '} ${m.name}: ${m.deepIn} deep imports in, ${m.checked}/${m.files} files with @ts-check`);
    }
    console.log(`${modules.filter((m) => m.converted).length} of ${modules.length} modules converted, ${total} deep imports between modules`);
    process.exit(0);
  }
  const problems = checkLayers();
  for (const p of problems) console.log(`${p.kind}: ${p.message}`);
  if (problems.length) process.exit(1);
  console.log('layers: ok');
}
