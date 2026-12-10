// #289 acceptance (written before the code): Workflows › Definitions in groups by intent. Code & Build
// first (one card per issue type: type chip, workflow name, what it proves, step count, a Default /
// Adjusted badge, filters All / Adjusted / Not installed, an "Import a workflow" card), Ship & Maintain
// below it (release, security, test-backfill, sync-fork), Planning & Design and Monitor & Improve apart,
// and the AI Arena nowhere on the screen (sidebar only).
//
// The seam is the screen's rendered HTML: the whole page script (views/workflows/workflows.js) runs in
// a vm sandbox with the app's globals it uses stubbed, the real DefaultWorkflow / IssueTypes /
// WorkflowInputs / display-name modules loaded, and refreshWorkflows() (what the Definitions tab calls)
// renders #workflows-list from api.listWorkflows / api.listProjects. No function of the file is pulled
// out by name, so the developer is free to restructure the helpers.
//
// DOM contract (data-testid / data attributes the screen exposes, also used by the E2E scenarios):
// - a group: data-testid="workflow-group", data-group = code-build | ship-maintain | planning-design | monitor-improve
// - an issue type's card: data-testid="workflow-type-card" data-type="<type>"; inside it
//   data-testid="workflow-type-chip" (the type) and data-testid="workflow-type-badge" (Default | Adjusted);
//   a type whose workflow is not installed: data-installed="false" and the words "Not installed"
// - the type filters: data-testid="workflow-type-filter" data-filter = all | adjusted | missing
// - the import card: data-testid="workflow-import-card" (in the Code & Build group)
// - any other workflow keeps its card: data-testid="workflow-card" data-file="<file>"
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox.js');
const { withIcons } = require('@craftorio/ui-kit/test/kit-icons'); // the kit's icons, loaded early in the app (#503)

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const pageFileOf = (rel) => require('../../../../scripts/source-tree').pageFile(ROOT, rel);

const TYPES = ['feat', 'fix', 'perf', 'refactor', 'style', 'test', 'docs', 'build', 'ci', 'chore', 'revert'];

function wf(file, name, category, { steps = 3, description = `${name} proves its work`, origin = 'default', inputs = {} } = {}) {
  return {
    file, name, category, origin, description,
    agents: {}, modes: [], outputs: {}, inputs: { task: {}, ...inputs },
    steps: Array.from({ length: steps }, (_, i) => ({ id: `step${i + 1}`, type: 'agent' })),
  };
}

// the bundled workflows (workflows/*.yaml) the way api.listWorkflows lists them
function bundled() {
  return [
    wf('feature.yaml', 'Feature', 'build', { steps: 9, description: 'Proves a feature with acceptance tests', inputs: { mode: { type: 'string', project: true, enum: ['local', 'remote', 'fork'], default: 'local' } } }),
    wf('fix.yaml', 'Fix', 'build', { steps: 6 }),
    wf('perf.yaml', 'Performance', 'build'),
    wf('refactor.yaml', 'Refactor', 'build'),
    wf('style.yaml', 'Style', 'build'),
    wf('test.yaml', 'Tests', 'build'),
    wf('write-doc.yaml', 'Write a document', 'plan'),
    wf('deps.yaml', 'Dependencies', 'build', { steps: 5 }),
    wf('ci.yaml', 'Continuous integration', 'build'),
    wf('chore.yaml', 'Chore', 'build'),
    wf('revert.yaml', 'Revert', 'build'),
    wf('release.yaml', 'Release', 'build'),
    wf('security.yaml', 'Security review', 'build'),
    wf('test-backfill.yaml', 'Test backfill', 'build'),
    wf('sync-fork.yaml', 'Sync fork', 'build'),
    wf('issue.yaml', 'Product Owner', 'plan'),
    wf('mockup-generate.yaml', 'Mockups', 'plan'),
    wf('sdlc-record.yaml', 'SDLC record', 'plan'),
    wf('analyze-project.yaml', 'Analyze project', 'monitor'),
    wf('retrospective.yaml', 'Retrospective', 'monitor'),
  ];
}

function fakeEl() {
  let html = '';
  return {
    get innerHTML() { return html; }, set innerHTML(v) { html = String(v); },
    value: '', textContent: '', dataset: {}, classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
    querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, setAttribute() {},
  };
}

// Runs the page script and renders the Definitions tab; `projects` / `currentProject`: the header's project.
// `then`: a script run in the page after the first render (e.g. pick a section pill and render again).
async function renderDefinitions({ workflows = bundled(), projects = [], currentProject = null, then = '' } = {}) {
  const els = new Map();
  const el = (sel) => { if (!els.has(sel)) els.set(sel, fakeEl()); return els.get(sel); };
  const sandbox = {
    state: { workflows: [], workflowsTab: 'definitions', view: 'workflows', projects: [] },
    api: {
      listWorkflows: async (opts) => (opts?.repositoryOnly ? [] : workflows.map((w) => ({ ...w }))),
      listPipelines: async () => [],
      listProjects: async () => projects,
    },
    CSS: { escape: (s) => String(s) },
    CurrentProject: { get: () => currentProject },
    Actions: { register() {} },
    registerView() {},
    takePendingImport() {},
    awaitsAcceptance: () => false,
    robotAvatar: () => '',
    errMsg: (e) => String(e?.message || e),
    showToast() {}, showView() {}, openDrawer() {}, paintNav() {}, refreshKeepAwake() {},
    confirmDialog: async () => true,
    setTimeout, clearTimeout, console,
  };
  sandbox.window = sandbox;
  sandbox.$ = (sel) => el(sel);
  sandbox.document = { querySelector: (sel) => el(sel), querySelectorAll: () => [], getElementById: (id) => el(`#${id}`), addEventListener() {} };
  vm.createContext(withIcons(withI18n(sandbox)));
  const app = ['dom.js', 'page-state.js', 'view-registry.js', 'app.js'].map((f) => read('packages', 'ui-kit', f)).join('\n');
  vm.runInContext([/const CATEGORIES = \{[\s\S]*?\n\};/, /const esc = \(s\) => [^\n]+;/].map((re) => re.exec(app)[0]).join('\n'), sandbox);
  for (const f of ['issue-types.js', 'display-name.js', 'default-workflow.js']) vm.runInContext(read('packages', 'shared', f), sandbox);
  vm.runInContext(read('packages', 'ui-kit', 'workflow-inputs.js'), sandbox);
  vm.runInContext(fs.readFileSync(pageFileOf('views/workflows/workflows.js'), 'utf8'), sandbox);
  assert.equal(typeof sandbox.refreshWorkflows, 'function', 'the page script defines refreshWorkflows');
  await sandbox.refreshWorkflows();
  if (then) vm.runInContext(then, sandbox);
  return String(el('#workflows-list').innerHTML) + String(el('#wf-sections').innerHTML);
}

// The HTML of each element whose opening tag carries data-testid="<testid>", up to the next one (or the end)
const blocks = (html, testid) => {
  const re = new RegExp(`<[^>]*data-testid="${testid}"[^>]*>`, 'g');
  const starts = [...html.matchAll(re)].map((m) => ({ at: m.index, tag: m[0] }));
  return starts.map((s, i) => ({ tag: s.tag, html: html.slice(s.at, i + 1 < starts.length ? starts[i + 1].at : html.length) }));
};
const attr = (tag, name) => (new RegExp(`\\s${name}="([^"]*)"`).exec(tag) || [])[1];
const groups = (html) => blocks(html, 'workflow-group').map((b) => ({ key: attr(b.tag, 'data-group'), html: b.html }));
const group = (html, key) => {
  const g = groups(html).find((x) => x.key === key);
  assert.ok(g, `the group ${key} is on the screen (data-testid="workflow-group" data-group="${key}")`);
  return g.html;
};
const typeCards = (html) => blocks(group(html, 'code-build'), 'workflow-type-card').map((b) => ({ type: attr(b.tag, 'data-type'), tag: b.tag, html: b.html }));
const typeCard = (html, type) => {
  const c = typeCards(html).find((x) => x.type === type);
  assert.ok(c, `Code & Build has the card of the ${type} type`);
  return c;
};
const files = (html) => [...html.matchAll(/data-file="([^"]+)"/g)].map((m) => m[1]);
const text = (html) => html.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

test('#289 the Definitions tab shows its groups in order: Code & Build, Ship & Maintain, then Planning & Design and Monitor & Improve', async () => {
  const html = await renderDefinitions();
  const keys = groups(html).map((g) => g.key);
  for (const k of ['code-build', 'ship-maintain', 'planning-design', 'monitor-improve']) assert.ok(keys.includes(k), `group ${k} missing: ${keys.join(', ')}`);
  assert.deepEqual(keys.slice(0, 2), ['code-build', 'ship-maintain'], 'Code & Build leads, Ship & Maintain right below it');
  assert.match(text(group(html, 'code-build')), /Code & Build/);
  assert.match(text(group(html, 'ship-maintain')), /Ship & Maintain/);
  assert.match(text(group(html, 'planning-design')), /Planning & Design/);
  assert.match(text(group(html, 'monitor-improve')), /Monitor & Improve/);
});

test('#289 Code & Build has one card per issue type, in the issue types\' order', async () => {
  const html = await renderDefinitions();
  assert.deepEqual(typeCards(html).map((c) => c.type), TYPES);
});

test('#289 a type card shows its type chip, the workflow it runs, what it proves and its step count', async () => {
  const html = await renderDefinitions();
  const feat = typeCard(html, 'feat');
  assert.match(feat.html, /data-testid="workflow-type-chip"[^>]*>\s*feat\s*</);
  assert.match(text(feat.html), /Feature/);
  assert.match(text(feat.html), /Proves a feature with acceptance tests/);
  assert.match(text(feat.html), /\b9 steps\b/);
  // the types whose bundled workflow is not named after them: build → deps, docs → write-doc
  assert.match(text(typeCard(html, 'build').html), /Dependencies/);
  assert.match(text(typeCard(html, 'build').html), /\b5 steps\b/);
  assert.match(text(typeCard(html, 'docs').html), /Write a document/);
});

test('#289 with no project choice every type card is marked Default', async () => {
  const html = await renderDefinitions();
  for (const c of typeCards(html)) {
    assert.match(c.html, /data-testid="workflow-type-badge"[^>]*>\s*Default\s*</, `${c.type} is Default`);
  }
});

test('#289 the project\'s own choice for a type is marked Adjusted and shows its workflow; the other types stay Default', async () => {
  const workflows = [...bundled(), wf('my-fix.yaml', 'My careful fix', 'build', { origin: 'custom' })];
  const projects = [{ id: 'p1', name: 'Shop', workflowKinds: { fix: { name: 'my-fix', inputs: {} } } }];
  const html = await renderDefinitions({ workflows, projects, currentProject: 'p1' });
  const fix = typeCard(html, 'fix');
  assert.match(fix.html, /data-testid="workflow-type-badge"[^>]*>\s*Adjusted\s*</);
  assert.match(text(fix.html), /My careful fix/);
  assert.match(typeCard(html, 'feat').html, /data-testid="workflow-type-badge"[^>]*>\s*Default\s*</);
});

test('#289 a type adjusted by the repository\'s manifest (its kinds) is marked Adjusted too', async () => {
  const workflows = [...bundled(), wf('my-fix.yaml', 'My careful fix', 'build', { origin: 'custom' })];
  const projects = [{ id: 'p1', name: 'Shop', manifest: { kinds: { fix: { name: 'my-fix', inputs: {} } } } }];
  const html = await renderDefinitions({ workflows, projects, currentProject: 'p1' });
  assert.match(typeCard(html, 'fix').html, /data-testid="workflow-type-badge"[^>]*>\s*Adjusted\s*</);
  assert.match(text(typeCard(html, 'fix').html), /My careful fix/);
  assert.match(typeCard(html, 'feat').html, /data-testid="workflow-type-badge"[^>]*>\s*Default\s*</);
});

test('#289 a type card shows the mode its entry runs in: a project with a remote and no own choice runs feat as a remote PR', async () => {
  const local = await renderDefinitions();
  assert.match(text(typeCard(local, 'feat').html), /Local merge/);
  const projects = [{ id: 'p1', name: 'Shop', repo: 'acme/shop' }];
  const remote = await renderDefinitions({ projects, currentProject: 'p1' });
  assert.match(text(typeCard(remote, 'feat').html), /Remote PR/);
  assert.doesNotMatch(text(typeCard(remote, 'feat').html), /Local merge/);
});

// A workflow a type card shows keeps what its card offered before #289: Open in builder, Download, Show in
// Start (and Run), on the screen with its file, so showWorkflowDefinition and the Agents menu still reach it
test('#289 a workflow shown by a type card keeps its card actions on the screen, reachable by its file', async () => {
  const html = await renderDefinitions();
  const byFile = blocks(html, 'workflow-card').filter((b) => attr(b.tag, 'data-file') === 'feature.yaml').map((b) => b.html).join('');
  const reach = typeCard(html, 'feat').html + byFile;
  assert.match(html, /data-file="feature\.yaml"/, 'an element of the screen carries data-file="feature.yaml"');
  for (const id of ['workflow-open-builder', 'workflow-download', 'workflow-show-in-start']) {
    assert.match(reach, new RegExp(`data-testid="${id}"`), `${id} reachable for feature.yaml`);
  }
});

// A type card and the full card below it show the same workflow: the counts say how many workflows the
// group holds, each once (10 build workflows here, 11 if docs' write-doc counts in Code & Build too)
test('#289 Code & Build counts each workflow once, though a type card and its full card both show it', async () => {
  const html = await renderDefinitions();
  const build = group(html, 'code-build');
  const head = text(build.slice(0, build.indexOf('</header>')));
  const badge = Number((/(\d+) workflows?\b/.exec(head) || [])[1]);
  assert.ok([10, 11].includes(badge), `the Code & Build header says ${badge} workflows (bundled: 10 build workflows + write-doc for docs)`);
  const pill = /data-section="code-build"[^>]*>[^<]*<span[^>]*>\s*(\d+)\s*</.exec(html);
  assert.ok(pill, 'the Code & Build section pill shows a count');
  assert.ok([10, 11].includes(Number(pill[1])), `the Code & Build pill says ${pill[1]}`);
});

// The workflow name on a type card leads to that workflow's full card: the card it points to is on the
// screen, also with the "Code & Build" pill picked and the workflow in another group (docs → write-doc)
test('#289 a type card\'s workflow name points to a full card on the screen, with the Code & Build pill picked too', async () => {
  const check = (html, when) => {
    const shown = new Set(blocks(html, 'workflow-card').map((b) => attr(b.tag, 'data-file')));
    for (const c of typeCards(html)) {
      const goto = (/data-goto="([^"]+)"/.exec(c.html) || [])[1];
      if (goto) assert.ok(shown.has(goto), `${when}: the ${c.type} card points to ${goto}, whose card is on the screen`);
    }
  };
  const all = await renderDefinitions();
  assert.equal(/data-goto="feature\.yaml"/.test(typeCard(all, 'feat').html), true, 'the feat card links to feature.yaml');
  check(all, 'all sections');
  const picked = await renderDefinitions({ then: "wfDefs.section = 'code-build'; renderWorkflowDefinitions();" });
  assert.equal(groups(picked).map((g) => g.key).join(','), 'code-build', 'the pill shows Code & Build alone');
  check(picked, 'Code & Build pill');
});

test('#289 a type whose workflow is not installed is marked Not installed', async () => {
  const html = await renderDefinitions({ workflows: bundled().filter((w) => w.file !== 'perf.yaml') });
  const perf = typeCard(html, 'perf');
  assert.equal(attr(perf.tag, 'data-installed'), 'false');
  assert.match(text(perf.html), /Not installed/);
  assert.notEqual(attr(typeCard(html, 'feat').tag, 'data-installed'), 'false');
  assert.doesNotMatch(text(typeCard(html, 'feat').html), /Not installed/);
});

test('#289 Code & Build offers the filters All / Adjusted / Not installed and an "Import a workflow" card', async () => {
  const html = await renderDefinitions();
  const build = group(html, 'code-build');
  const filters = blocks(build, 'workflow-type-filter').map((b) => [attr(b.tag, 'data-filter'), text(b.html.slice(0, b.html.indexOf('</') + 1)).trim()]);
  assert.deepEqual(filters.map(([k]) => k), ['all', 'adjusted', 'missing']);
  assert.match(filters[0][1], /^All\b/);
  assert.match(filters[1][1], /^Adjusted\b/);
  assert.match(filters[2][1], /^Not installed\b/);
  assert.equal(blocks(build, 'workflow-import-card').length, 1, 'one "Import a workflow" card in Code & Build');
  assert.match(text(blocks(build, 'workflow-import-card')[0].html), /Import a workflow/i);
});

test('#289 release, security, test-backfill and sync-fork sit in Ship & Maintain, not in Code & Build', async () => {
  const html = await renderDefinitions();
  const ship = files(group(html, 'ship-maintain'));
  for (const f of ['release.yaml', 'security.yaml', 'test-backfill.yaml', 'sync-fork.yaml']) assert.ok(ship.includes(f), `${f} in Ship & Maintain`);
  const build = group(html, 'code-build');
  for (const f of ['release.yaml', 'security.yaml', 'test-backfill.yaml', 'sync-fork.yaml']) assert.ok(!files(build).includes(f), `${f} not in Code & Build`);
  assert.doesNotMatch(text(build), /Release|Security review|Test backfill|Sync fork/);
});

test('#289 Planning & Design holds the planning workflows and Monitor & Improve analyze-project and the retrospective, none in Code & Build', async () => {
  const html = await renderDefinitions();
  const plan = files(group(html, 'planning-design'));
  for (const f of ['issue.yaml', 'write-doc.yaml', 'mockup-generate.yaml', 'sdlc-record.yaml']) assert.ok(plan.includes(f), `${f} in Planning & Design`);
  const monitor = files(group(html, 'monitor-improve'));
  for (const f of ['analyze-project.yaml', 'retrospective.yaml']) assert.ok(monitor.includes(f), `${f} in Monitor & Improve`);
  const build = files(group(html, 'code-build'));
  for (const f of ['issue.yaml', 'mockup-generate.yaml', 'sdlc-record.yaml', 'analyze-project.yaml', 'retrospective.yaml']) assert.ok(!build.includes(f), `${f} not in Code & Build`);
});

test('#289 the AI Arena is not on the Workflows screen, in no group', async () => {
  const html = await renderDefinitions();
  assert.ok(groups(html).length >= 4, 'the screen renders its groups');
  assert.doesNotMatch(html, /AI Arena|ai-arena/i);
});
