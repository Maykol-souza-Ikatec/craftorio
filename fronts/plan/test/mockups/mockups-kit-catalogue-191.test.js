// #191 the Kit tab as a Storybook-like component catalogue: the pure rules (packages/shared/mockup-model.js:
// kitCatalogue, componentRules, tokensUsed, kitStates, stateCss, formatSampleHtml, Foundations), the gallery's
// single-sample mode (packages/engine/fronts/plan/domains/mockups.js componentsPage: ?only=, no name or
// source, the component's background, its height posted), the ui-kit-map's new fields (kind, variant,
// description, background) kept in kit.json, the project's fonts copied into the kit
// (../domains/kit-fonts.js: local @font-face files; Google Fonts only with a fetch) and mockups:source
// (the lines of a component's source, refused outside the project). The workflow and its skill ask for
// the new fields and forbid a sample's own background box.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const yaml = require('js-yaml');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const M = require('@craftorio/shared/mockup-model');
const load = () => require('@craftorio/engine/fronts/plan/domains/mockups');
const loadFonts = () => require('@craftorio/engine/fronts/plan/domains/kit-fonts');
const loadChannels = () => require('@craftorio/engine/fronts/plan/channels/mockups');

const GIT_VARS = ['GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM', 'GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL'];
const rm = (dir) => { try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* best effort */ } };
function tmp(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => rm(dir));
  return dir;
}
// a temp workspace with an isolated git config; process.env restored after
function workspace(t) {
  const ws = tmp(t, 'mockups-ws-191-');
  const cfg = path.join(tmp(t, 'mockups-cfg-191-'), 'config');
  fs.writeFileSync(cfg, '[user]\n\tname = Test\n\temail = test@example.com\n[init]\n\tdefaultBranch = main\n[core]\n\tautocrlf = false\n');
  const saved = Object.fromEntries(GIT_VARS.map((k) => [k, process.env[k]]));
  Object.assign(process.env, {
    GIT_CONFIG_GLOBAL: cfg, GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.com', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.com',
  });
  t.after(() => { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  return ws;
}
const read = (ws, rel) => fs.readFileSync(path.join(ws, 'mockups', 'p1', ...rel.split('/')), 'utf8');

const TOKENS = ':root {\n  --night: #0b1220;\n  --paper: #f3efe6;\n  --amber: #f5b041;\n  --ink: #101828;\n  --accent: var(--amber);\n  --space-1: 16px;\n  --radius-sm: 8px;\n  --body: "IBM Plex Sans", system-ui, sans-serif;\n  --ink: #15111f;\n}\n';
const CSS = [
  '.btn { background: var(--accent); padding: var(--space-1); border-radius: var(--radius-sm); }',
  '.btn:hover { box-shadow: 0 0 0 2px var(--amber); }',
  '.btn:focus-visible { outline: 2px solid var(--ink); }',
  '.post-card { background: var(--paper); color: var(--ink); }',
  '.field input[aria-invalid="true"] { border-color: red; }',
  '@media (max-width: 560px) { .post-card { padding: 4px; } }',
].join('\n');
const COMPONENTS = [
  { name: 'Button/primary', class: 'btn', source: 'src/ui.css:1', html: '<a class="btn" href="#">Assinar</a>' },
  { name: 'Card/post', class: 'post-card', source: 'src/ui.css:4-5', html: '<a class="post-card" href="#"><h3>T</h3></a>', background: 'var(--paper)', description: 'A post in the list.' },
  { name: 'Kicker', class: 'kicker', source: 'src/ui.css:9', html: '<p class="kicker">Capítulo 7</p>' },
  { name: 'TopBar', class: 'top', kind: 'navigation', html: '<header class="top">x</header>' },
  { name: 'Form/newsletter', class: 'field', html: '<label class="field">E-mail<input type="email"></label>' },
];

// ---- the catalogue ---------------------------------------------------------------------------------

test('#191 kitCatalogue groups the components by kind: the given kind, else the name\'s prefix, else Other', () => {
  const groups = M.kitCatalogue(COMPONENTS);
  assert.deepEqual(groups.map((g) => [g.kind, g.items.map((c) => c.name)]), [
    ['button', ['Button/primary']], ['card', ['Card/post']], ['form', ['Form/newsletter']], ['navigation', ['TopBar']], ['other', ['Kicker']],
  ]);
});

test('#191 kitCatalogue gives each component its variant, frame size and slug', () => {
  const items = M.kitCatalogue(COMPONENTS).flatMap((g) => g.items);
  assert.deepEqual(items.map((c) => [c.variant, c.size, c.slug]), [
    ['primary', 's', 'button-primary'], ['post', 'm', 'card-post'], ['newsletter', 'm', 'form-newsletter'], ['TopBar', 'l', 'topbar'], ['Kicker', 'm', 'kicker'],
  ]);
});

test('#191 an unknown kind falls back to the name\'s prefix; a size the kit map gives wins', () => {
  const [c] = M.kitCatalogue([{ name: 'Tag/topic', kind: 'widget', size: 'page' }]).flatMap((g) => g.items);
  assert.deepEqual([c.kind, c.size], ['badge', 'l']);
});

test('#191 componentRules keeps the rules naming one of the sample\'s classes, @media rules included', () => {
  const rules = M.componentRules(CSS, COMPONENTS[1]);
  assert.deepEqual(rules.map((r) => [r.sel, r.media]), [['.post-card', null], ['.post-card', '@media (max-width: 560px)']]);
});

test('#191 rulesCss writes one declaration per line and groups the @media rules at the end', () => {
  const text = M.rulesCss(M.componentRules(CSS, COMPONENTS[1]));
  assert.equal(text, '.post-card {\n  background: var(--paper);\n  color: var(--ink);\n}\n\n@media (max-width: 560px) {\n  .post-card {\n    padding: 4px;\n  }\n}');
});

test('#191 tokensUsed resolves each var() through the kit, the last declaration winning', () => {
  const used = M.tokensUsed(M.componentRules(CSS, COMPONENTS[0]), COMPONENTS[0].html, TOKENS);
  assert.deepEqual(used, [
    { name: '--accent', value: '#f5b041' }, { name: '--space-1', value: '16px' }, { name: '--radius-sm', value: '8px' },
    { name: '--amber', value: '#f5b041' }, { name: '--ink', value: '#15111f' },
  ]);
});

test('#191 tokensUsed answers null for a token the kit lacks', () => {
  assert.deepEqual(M.tokensUsed([], '<div style="color: var(--missing)"></div>', TOKENS), [{ name: '--missing', value: null }]);
});

test('#191 kitStates offers hover, focus and error only when the component\'s CSS has them', () => {
  assert.deepEqual([
    M.kitStates(M.componentRules(CSS, COMPONENTS[0])),
    M.kitStates(M.componentRules(CSS, COMPONENTS[1])),
    M.kitStates(M.componentRules(CSS, COMPONENTS[4])),
  ], [['normal', 'hover', 'focus'], ['normal'], ['normal', 'error']]);
});

test('#191 stateCss repeats the :hover and :focus rules on the kit-hover and kit-focus classes', () => {
  assert.equal(M.stateCss(CSS), '.btn.kit-hover { box-shadow: 0 0 0 2px var(--amber); }\n.btn.kit-focus { outline: 2px solid var(--ink); }');
});

test('#191 formatSampleHtml puts one element per line, indented, an empty element on one line', () => {
  assert.equal(M.formatSampleHtml("<div class='a'><span></span><b>x</b><input type='email'></div>"), "<div class='a'>\n  <span></span>\n  <b>x</b>\n  <input type='email'>\n</div>");
});

test('#191 Foundations: colour, font and spacing tokens, each name once', () => {
  assert.deepEqual([
    M.colorTokens(TOKENS).map((x) => `${x.name}=${x.value}`),
    M.fontTokens(TOKENS).map((x) => x.name),
    M.spaceTokens(TOKENS).map((x) => x.name),
  ], [['--night=#0b1220', '--paper=#f3efe6', '--amber=#f5b041', '--ink=#15111f', '--accent=#f5b041'], ['--body'], ['--space-1', '--radius-sm']]);
});

test('#191 pageBackground picks the kit\'s page-like token, white without one', () => {
  assert.deepEqual([M.pageBackground(TOKENS), M.pageBackground(':root { --x: 1px; }')], ['var(--night)', '#ffffff']);
});

// ---- the gallery's single-sample mode -----------------------------------------------------------

async function kitWithMap(t, extra = {}) {
  const ws = workspace(t);
  const m = load();
  await m.writeKit(ws, 'p1', { tokensCss: TOKENS, kit: { tokens: [] } });
  await m.applyKitMap(ws, 'p1', { components_css: CSS, components: COMPONENTS, inferences: [], ...extra });
  return { ws, m };
}

test('#191 applyKitMap keeps each component\'s kind, variant, description and background, and the kit\'s background', async (t) => {
  const { ws } = await kitWithMap(t, { background: 'var(--night)', components: [{ ...COMPONENTS[0], kind: 'button', variant: 'Primary', description: 'Main action.', background: 'var(--night)', size: 'small' }] });
  const kit = JSON.parse(read(ws, 'kit/kit.json'));
  assert.deepEqual([kit.background, kit.components[0]], ['var(--night)', { ...COMPONENTS[0], kind: 'button', variant: 'Primary', description: 'Main action.', background: 'var(--night)', size: 'small' }]);
});

test('#191 the gallery marks each section with its frame size and its background (its own, else the kit\'s)', async (t) => {
  const { ws } = await kitWithMap(t, { background: 'var(--night)' });
  const html = read(ws, 'kit/components.html');
  assert.equal(/<section class="kit-component kit-size-s" id="c-button-primary"[^>]*data-bg="var\(--night\)"/.test(html), true);
  assert.equal(/<section class="kit-component kit-size-m" id="c-card-post"[^>]*data-bg="var\(--paper\)"/.test(html), true);
});

test('#191 without a kit background the gallery takes the tokens\' page background', async (t) => {
  const { ws } = await kitWithMap(t);
  assert.equal(read(ws, 'kit/components.html').includes('id="c-button-primary" data-component="Button/primary" data-bg="var(--night)"'), true);
});

test('#191 the gallery\'s ?only= mode hides the name and the source, posts its height and sets the state classes', async (t) => {
  const { ws } = await kitWithMap(t);
  const html = read(ws, 'kit/components.html');
  for (const piece of [
    "q.get('only')", 'html.kit-one .kit-component > h2, html.kit-one .kit-source { display: none; }', "type: 'kit:size'",
    "el.classList.add('kit-' + state)", "setAttribute('aria-invalid', 'true')", '.btn.kit-hover { box-shadow', '<link rel="stylesheet" href="fonts.css">',
  ]) assert.equal(html.includes(piece), true, piece);
});

test('#191 the gallery still names each component and its source for the full page (the .zip export)', async (t) => {
  const { ws } = await kitWithMap(t);
  const html = read(ws, 'kit/components.html');
  assert.deepEqual([html.includes('<h2>Card/post</h2>'), html.includes('<p class="kit-source">src/ui.css:4-5</p>')], [true, true]);
});

// ---- fonts ---------------------------------------------------------------------------------------

function project(t, files) {
  const dir = tmp(t, 'kit-project-191-');
  for (const [rel, data] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), data);
  }
  return dir;
}

test('#191 collectFonts copies a local @font-face file and points the rule at fonts/<file>', async (t) => {
  const css = '@font-face { font-family: "Brand"; src: url("../fonts/brand.woff2") format("woff2"); }';
  const folder = project(t, { 'src/app.css': css, 'fonts/brand.woff2': 'WOFF2DATA' });
  const out = await loadFonts().collectFonts({ folder, files: [{ file: 'src/app.css', text: css }] });
  assert.deepEqual([out.files.length, out.files[0].data.toString(), /url\("fonts\/[0-9a-f]{16}\.woff2"\)/.test(out.css), out.css.includes('font-family: "Brand"')], [1, 'WOFF2DATA', true, true]);
});

test('#191 collectFonts leaves out a url outside the project and never fetches without a fetch', async (t) => {
  const css = '@font-face { font-family: "X"; src: url("../../../outside.woff2"); }';
  const folder = project(t, { 'src/app.css': css, 'index.html': '<link href="https://fonts.googleapis.com/css2?family=Archivo&display=swap" rel="stylesheet">' });
  const out = await loadFonts().collectFonts({ folder, files: [{ file: 'src/app.css', text: css }] });
  assert.deepEqual([out.css, out.files], ['', []]);
});

test('#191 collectFonts downloads the Google Fonts the pages load, latin faces only, from fonts.gstatic.com only', async (t) => {
  const folder = project(t, { 'index.html': '<link href="https://fonts.googleapis.com/css2?family=Archivo:wght@400;700&amp;display=swap" rel="stylesheet">' });
  const google = [
    '/* cyrillic */\n@font-face { font-family: "Archivo"; src: url(https://fonts.gstatic.com/s/a/cyr.woff2) format("woff2"); }',
    '/* latin */\n@font-face { font-family: "Archivo"; font-weight: 400; src: url(https://fonts.gstatic.com/s/a/latin.woff2) format("woff2"); }',
    '/* latin-ext */\n@font-face { font-family: "Archivo"; src: url(https://evil.example/x.woff2) format("woff2"); }',
  ].join('\n');
  const asked = [];
  const fetch = async (url) => {
    asked.push(url);
    if (url.startsWith('https://fonts.googleapis.com/')) return { ok: true, text: async () => google };
    return { ok: true, arrayBuffer: async () => new TextEncoder().encode(`FONT:${url}`).buffer };
  };
  const out = await loadFonts().collectFonts({ folder, files: [], fetch });
  assert.deepEqual(asked, ['https://fonts.googleapis.com/css2?family=Archivo:wght@400;700&display=swap', 'https://fonts.gstatic.com/s/a/latin.woff2']);
  assert.deepEqual([out.files.length, (out.css.match(/@font-face/g) || []).length, out.css.includes('gstatic')], [1, 1, false]);
});

test('#191 writeKit writes kit/fonts.css and kit/fonts/<file> in the same commit', async (t) => {
  const ws = workspace(t);
  const m = load();
  await m.writeKit(ws, 'p1', { tokensCss: TOKENS, fonts: { css: '@font-face { src: url("fonts/a.woff2"); }\n', files: [{ name: 'a.woff2', data: Buffer.from('A') }] } });
  const files = require('child_process').execFileSync('git', ['show', '--name-only', '--format=', 'HEAD'], { cwd: path.join(ws, 'mockups', 'p1') }).toString().trim().split('\n').sort();
  assert.deepEqual(files.filter((f) => f.includes('font')), ['kit/fonts.css', 'kit/fonts/a.woff2']);
});

// ---- the source viewer --------------------------------------------------------------------------

function sourceChannel(t, folder) {
  const ws = workspace(t);
  const projectsDir = tmp(t, 'kit-projects-191-');
  fs.writeFileSync(path.join(projectsDir, 'p1.json'), JSON.stringify({ name: 'P1', folder }));
  const list = loadChannels()({ ws: { root: ws, projects: projectsDir }, events: null });
  return list.find((c) => c.channel === 'mockups:source').fn;
}

test('#191 mockups:source answers the file\'s lines with the cited range', async (t) => {
  const folder = project(t, { 'src/ui.css': 'a\nb\nc\nd\ne\n' });
  const out = await sourceChannel(t, folder)({ projectId: 'p1', source: 'src/ui.css:2-3' });
  assert.deepEqual([out.file, out.start, out.end, out.first, out.lines.slice(0, 5), out.total], ['src/ui.css', 2, 3, 1, ['a', 'b', 'c', 'd', 'e'], 6]);
});

test('#191 mockups:source refuses a path outside the project', async (t) => {
  const folder = project(t, { 'src/ui.css': 'a\n' });
  const read = sourceChannel(t, folder);
  await assert.rejects(async () => read({ projectId: 'p1', source: '../outside.css:1' }), /Not a file of the project/);
});

// ---- the workflow and its skill -----------------------------------------------------------------

test('#191 ui-kit-map asks for kind, variant, description and background, and the kit\'s background', () => {
  const wf = yaml.load(fs.readFileSync(path.join(ROOT, 'workflows', 'ui-kit-map.yaml'), 'utf8'));
  const schema = wf.steps.find((s) => s.id === 'components').output_schema;
  const item = schema.properties.components.items.properties;
  assert.deepEqual([item.kind.enum, Object.keys(item).filter((k) => ['variant', 'description', 'background', 'size'].includes(k)), !!schema.properties.background],
    [['button', 'badge', 'card', 'form', 'navigation', 'layout', 'other'], ['variant', 'description', 'background', 'size'], true]);
});

test('#191 the ui-kit-extraction skill forbids a sample\'s own background box', () => {
  const skill = fs.readFileSync(path.join(ROOT, 'skills', 'ui-kit-extraction', 'SKILL.md'), 'utf8');
  assert.equal(/never wraps itself in a coloured box/.test(skill), true);
});
