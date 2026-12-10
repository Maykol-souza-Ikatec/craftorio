// #194 the mockup designer's model, the screens (acceptance tests, written before the code): the New mockup dialog
// and its Recreate from the app mode (fronts/plan/views/mockups/mockups.js) and the editor's chat
// (fronts/plan/views/mockups/mockup-editor.js), in the renderer harness (packages/ui-kit/test/renderer-app-harness.js)
// with a fake window.api. The contract assumed:
// - the dialog has a provider select (id and data-testid mockups-new-provider) and a model select (id and
//   data-testid mockups-new-model), filled from window.ChatModels (no list of its own): one provider option per
//   agent CLI (its value the CLI id or its provider type), its models as options;
// - it opens on Claude + claude-fable-5-2; Fable's option reads "Recommended for mockups" whatever is chosen,
//   no other option does; data-testid mockups-new-model-hint shows "Recommended for mockups" while Fable is chosen;
// - a CLI that is not installed or not signed in (api.envDetails(): [{ id, path, connected }], SetupModel's
//   states) is a disabled option with its reason ("Not installed" / "Not signed in");
// - the dialog's estimate (mockups-new-estimate) names the chosen model (the api's estimate given the model);
// - Create / Recreate pass the chosen provider and model to api.createMockupScreen / api.recreateMockupFromApp;
// - the last choice is kept per project in the page's localStorage and preselected next time (a new page with
//   the same storage); another project still opens on Fable;
// - the editor's chat: a model select (data-testid mockups-chat-model) on the screen's model (mockups:list's
//   item designer_provider / designer_model); the turn estimate names it; Send passes it to api.sendMockupChat.
// - the estimates: the page asks for the chosen model's (api.estimateMockupCost given the model; the fake answers
//   'opus' when it gets none, as the service did before #194), or MockupModel.estimateCost(action, { model }).
// - i18n: packages/shared/i18n/en.json has "Recommended for mockups", pt-BR.json "Recomendado para mockups".
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadApp, text } = require('@craftorio/ui-kit/test/renderer-app-harness');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FABLE = 'claude-fable-5-2';
const OPUS = 'claude-opus-5-5';
const CODEX = 'gpt-6-luna';
const KNOWN_MODELS = [FABLE, OPUS, 'claude-sonnet-5-5', 'claude-haiku-5-5', CODEX, 'grok-4.7'];
const RECOMMENDED = 'Recommended for mockups';
const KIT = {
  tokensCss: ':root {\n  --night: #0b1220;\n}\n',
  componentsCss: '.btn { background: var(--night); }\n',
  kit: { sources: ['src/ui.css'], tokens: [{ name: '--night', value: '#0b1220', file: 'src/ui.css' }], components: [{ name: 'Button/primary', class: 'btn', source: 'src/ui.css:1', html: "<a class='btn' href='#'>Go</a>" }], inferences: [], builtAt: new Date().toISOString(), mappedAt: new Date().toISOString() },
};
// claude and codex ready, grok not installed (env:details' entries)
const ENV = [
  { id: 'claude', path: '/usr/bin/claude', connected: true },
  { id: 'codex', path: '/usr/bin/codex', connected: true },
  { id: 'grok', path: null, connected: false },
];

// every string in the arguments, deep (an object's values too)
const strings = (x) => (typeof x === 'string' ? [x] : Array.isArray(x) ? x.flatMap(strings) : x && typeof x === 'object' ? Object.values(x).flatMap(strings) : []);
// the estimate the service answers: the model it is given, else 'opus' (as before #194: the page must ask for the
// model it shows); a price range per model
const PRICE = { [FABLE]: [0.3, 0.9], [OPUS]: [0.4, 1.2], [CODEX]: [0.2, 0.7], 'grok-4.7': [0.2, 0.8] };
const estimateFor = (...args) => {
  const model = strings(args).find((s) => KNOWN_MODELS.includes(s)) || 'opus';
  const [min, max] = PRICE[model] || [0.1, 0.5];
  return { model, min, max };
};

const PROJECTS = async () => [
  { id: 'p1', name: 'Project One', repo: 'https://github.com/o/r', folder: 'C:/repo', localPreview: { command: 'npm run dev', url: 'http://localhost:5173' } },
  { id: 'p2', name: 'Project Two', repo: 'https://github.com/o/r2', folder: 'C:/repo2' },
];

// the Mockups screen of `project`, with `storage` as the page's localStorage
// (`api` overrides the fake's methods)
async function mockups({ project = 'p1', storage = {}, api = {} } = {}) {
  const app = loadApp({
    storage: { 'craftorio.currentProject': project, ...storage },
    api: {
      listProjects: PROJECTS,
      getSettings: async () => ({ lastProject: project }),
      listMockups: async () => [],
      readMockupKit: async () => JSON.parse(JSON.stringify(KIT)),
      listActiveRuns: async () => [],
      envDetails: async () => JSON.parse(JSON.stringify(ENV)),
      estimateMockupCost: async (...args) => estimateFor(...args),
      createMockupScreen: async () => ({ slug: 'home', commit: null, runId: 'r-194' }),
      recreateMockupFromApp: async () => ({ slug: 'home', commit: null, runId: 'r-194' }),
      ...api,
    },
  });
  app.sandbox.setInterval = () => 1;
  app.sandbox.clearInterval = () => {};
  await app.boot();
  app.run("showView('mockups')");
  await app.settle(10);
  return app;
}

// all the markup the page's elements hold, the view's own markup included
const allMarkup = (app) => [...app.elements.values(), ...app.created].map((e) => String(e.innerHTML || ''))
  .concat(String(app.defs.get('mockups')?.markup || '')).join('\n');
// a select's options: its element's innerHTML, else the markup after its data-testid up to </select>
function optionsOf(app, id) {
  let html = String(app.el(`#${id}`).innerHTML || '');
  if (!html.includes('<option')) {
    const all = allMarkup(app);
    const at = all.indexOf(`data-testid="${id}"`);
    html = at < 0 ? '' : all.slice(at, all.indexOf('</select>', at));
  }
  return [...html.matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/g)].map(([, attrs, inner]) => ({
    value: (/\bvalue="([^"]*)"/.exec(attrs) || [])[1] ?? text(inner).trim(),
    selected: /\bselected\b/.test(attrs),
    disabled: /\bdisabled\b/.test(attrs),
    label: `${text(inner)} ${(/\btitle="([^"]*)"/.exec(attrs) || [])[1] || ''}`.replace(/\s+/g, ' ').trim(),
  }));
}
// what a select shows: its element's value, else its selected option
const valueOf = (app, id) => String(app.el(`#${id}`).value || optionsOf(app, id).find((o) => o.selected)?.value || '');
const isProvider = (value, id) => value === id || value === { claude: 'claude-code', codex: 'codex-cli', grok: 'grok-cli' }[id];
const providerOption = (app, id) => optionsOf(app, 'mockups-new-provider').find((o) => isProvider(o.value, id)) || null;
async function choose(app, id, value) {
  const el = app.el(`#${id}`);
  el.value = value;
  const ev = { type: 'change', target: el, currentTarget: el, preventDefault() {}, stopPropagation() {} };
  await el.onchange?.(ev);
  el.dispatchEvent(ev);
  await app.settle(10);
}
async function chooseProvider(app, id) {
  await choose(app, 'mockups-new-provider', providerOption(app, id)?.value || id);
}
async function submit(app, title = 'Home') {
  app.el('#mockups-new-title').value = title;
  await app.el('#mockups-new-form').onsubmit?.({ preventDefault() {}, stopPropagation() {} });
  await app.settle(10);
}
const openNew = async (app) => { await app.click('#btn-mockups-new'); await app.settle(10); };
const openRecreate = async (app) => { await app.click('#btn-mockups-recreate'); await app.settle(10); };
const estimateLine = (app) => String(app.el('#mockups-new-estimate').textContent || '');
const hintText = (app) => {
  const all = allMarkup(app);
  const at = all.indexOf('data-testid="mockups-new-model-hint"');
  const inMarkup = at < 0 ? '' : text(all.slice(all.lastIndexOf('<', at), all.indexOf('</', at)));
  return `${inMarkup} ${app.el('[data-testid="mockups-new-model-hint"]').textContent || ''} ${app.el('#mockups-new-model-hint').textContent || ''}`;
};

// ---- the defaults ---------------------------------------------------------------------------------------

test('#194 New mockup opens on provider Claude and model claude-fable-5-2', async () => {
  const app = await mockups();
  await openNew(app);
  assert.deepEqual([isProvider(valueOf(app, 'mockups-new-provider'), 'claude'), valueOf(app, 'mockups-new-model')], [true, FABLE]);
});

test('#194 Fable\'s option reads "Recommended for mockups" and no other model\'s does', async () => {
  const app = await mockups();
  await openNew(app);
  const marked = optionsOf(app, 'mockups-new-model').filter((o) => o.label.includes(RECOMMENDED)).map((o) => o.value);
  assert.deepEqual(marked, [FABLE]);
});

test('#194 the model hint says "Recommended for mockups" while Fable is chosen', async () => {
  const app = await mockups();
  await openNew(app);
  assert.equal(hintText(app).includes(RECOMMENDED), true);
});

test('#194 Recreate from the app opens on Claude + claude-fable-5-2 too', async () => {
  const app = await mockups();
  await openRecreate(app);
  assert.deepEqual([isProvider(valueOf(app, 'mockups-new-provider'), 'claude'), valueOf(app, 'mockups-new-model')], [true, FABLE]);
});

test('#194 Create without touching the model passes claude / claude-fable-5-2', async () => {
  const app = await mockups();
  await openNew(app);
  await submit(app);
  const args = strings(app.callsTo('createMockupScreen')[0] || []);
  assert.deepEqual([args.includes('Home'), args.some((s) => isProvider(s, 'claude')), args.includes(FABLE)], [true, true, true]);
});

test('#194 Recreate without touching the model passes claude / claude-fable-5-2', async () => {
  const app = await mockups();
  await openRecreate(app);
  await submit(app);
  const args = strings(app.callsTo('recreateMockupFromApp')[0] || []);
  assert.deepEqual([args.includes('Home'), args.some((s) => isProvider(s, 'claude')), args.includes(FABLE)], [true, true, true]);
});

// ---- any provider ---------------------------------------------------------------------------------------

test('#194 the provider select lists every agent CLI of window.ChatModels', async () => {
  const app = await mockups();
  await openNew(app);
  const expected = JSON.parse(app.run('JSON.stringify(Object.entries(ChatModels.PROVIDERS).map(([type, p]) => [type, p.key]))'));
  const values = optionsOf(app, 'mockups-new-provider').map((o) => o.value);
  assert.deepEqual(expected.filter(([type, key]) => !values.includes(type) && !values.includes(key)), []);
});

test('#194 a CLI that is not installed is a disabled option with its reason', async () => {
  const app = await mockups();
  await openNew(app);
  const grok = providerOption(app, 'grok');
  assert.deepEqual([!!grok, grok?.disabled, /not installed/i.test(grok?.label || '')], [true, true, true]);
});

test('#194 installed and signed-in CLIs are enabled', async () => {
  const app = await mockups();
  await openNew(app);
  assert.deepEqual(['claude', 'codex'].map((id) => providerOption(app, id)?.disabled), [false, false]);
});

test('#194 choosing Codex lists Codex\'s models and Create passes codex / its model', async () => {
  const app = await mockups();
  await openNew(app);
  await chooseProvider(app, 'codex');
  const offered = optionsOf(app, 'mockups-new-model').map((o) => o.value);
  await choose(app, 'mockups-new-model', CODEX);
  await submit(app);
  const args = strings(app.callsTo('createMockupScreen')[0] || []);
  assert.deepEqual([offered.includes(CODEX), offered.includes(FABLE), args.includes('Home'), args.some((s) => isProvider(s, 'codex')), args.includes(CODEX)], [true, false, true, true, true]);
});

// ---- the estimate follows the choice --------------------------------------------------------------------

test('#194 the dialog\'s estimate names claude-fable-5-2 on open, never opus', async () => {
  const app = await mockups();
  await openNew(app);
  assert.deepEqual([estimateLine(app).includes(FABLE), /opus/i.test(estimateLine(app))], [true, false]);
});

test('#194 choosing Opus, then a Codex model, changes the estimate to that model', async () => {
  const app = await mockups();
  await openNew(app);
  await choose(app, 'mockups-new-model', OPUS);
  const opus = estimateLine(app);
  await chooseProvider(app, 'codex');
  await choose(app, 'mockups-new-model', CODEX);
  const codex = estimateLine(app);
  assert.deepEqual([opus.includes(OPUS), opus.includes('$1.20'), codex.includes(CODEX), codex.includes('$0.70'), /fable|opus/i.test(codex)], [true, true, true, true, false]);
});

test('#194 "Recommended for mockups" stays on Fable\'s option when Opus is chosen', async () => {
  const app = await mockups();
  await openNew(app);
  await choose(app, 'mockups-new-model', OPUS);
  const marked = optionsOf(app, 'mockups-new-model').filter((o) => o.label.includes(RECOMMENDED)).map((o) => o.value);
  assert.deepEqual([valueOf(app, 'mockups-new-model'), marked], [OPUS, [FABLE]]);
});

// ---- remembered per project -----------------------------------------------------------------------------

test('#194 the last choice is preselected next time for the same project', async () => {
  const first = await mockups();
  await openNew(first);
  await chooseProvider(first, 'codex');
  await choose(first, 'mockups-new-model', CODEX);
  await submit(first);
  const saved = Object.fromEntries(first.sandbox.localStorage.store);
  const next = await mockups({ storage: saved });
  await openNew(next);
  assert.deepEqual([isProvider(valueOf(next, 'mockups-new-provider'), 'codex'), valueOf(next, 'mockups-new-model')], [true, CODEX]);
});

test('#194 another project still opens on Fable after a choice in the first one', async () => {
  const first = await mockups();
  await openNew(first);
  await choose(first, 'mockups-new-model', OPUS);
  await submit(first);
  const saved = Object.fromEntries(first.sandbox.localStorage.store);
  delete saved['craftorio.currentProject'];
  const other = await mockups({ project: 'p2', storage: saved });
  await openNew(other);
  const remembered = await mockups({ storage: saved });
  await openNew(remembered);
  assert.deepEqual([valueOf(other, 'mockups-new-model'), valueOf(remembered, 'mockups-new-model')], [FABLE, OPUS]);
});

// ---- the editor's chat ----------------------------------------------------------------------------------

const VERSION = { commit: 'c41e2a9aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', message: 'home: Generate Home', date: new Date().toISOString() };
const SCREEN = { slug: 'home', title: 'Home', source: { kind: 'prompt' }, components: 'static-kit', createdAt: new Date().toISOString(), designer_provider: 'codex', designer_model: CODEX };
// the editor window of screen `home` (`api` overrides the fake's methods)
async function editor({ api = {} } = {}) {
  const app = loadApp({
    storage: { 'craftorio.currentProject': 'p1' },
    api: {
      listProjects: PROJECTS,
      getSettings: async () => ({ lastProject: 'p1' }),
      listMockups: async () => [{ ...SCREEN }],
      listMockupVersions: async () => [VERSION],
      readMockupChat: async () => [],
      envDetails: async () => JSON.parse(JSON.stringify(ENV)),
      estimateMockupCost: async (...args) => estimateFor(...args),
      sendMockupChat: async () => ({ commit: null, problems: [], reply: 'Done.', costUsd: 0 }),
      ...api,
    },
  });
  app.sandbox.location.search = '?window=mockup&project=p1&slug=home';
  await app.boot();
  await app.settle(10);
  return app;
}
const editorMarkup = (app) => [...app.elements.values(), ...app.created].map((e) => String(e.innerHTML || '')).join('\n');
function chatModelOptions(app) {
  let html = String(app.el('#mockups-chat-model').innerHTML || app.el('[data-testid="mockups-chat-model"]').innerHTML || '');
  if (!html.includes('<option')) {
    const all = editorMarkup(app);
    const at = all.indexOf('data-testid="mockups-chat-model"');
    html = at < 0 ? '' : all.slice(at, all.indexOf('</select>', at));
  }
  return [...html.matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/g)].map(([, attrs, inner]) => ({
    value: (/\bvalue="([^"]*)"/.exec(attrs) || [])[1] ?? text(inner).trim(),
    selected: /\bselected\b/.test(attrs),
  }));
}

test('#194 the editor\'s chat has a model select on the model the screen was made with', async () => {
  const app = await editor();
  const opts = chatModelOptions(app);
  const value = String(app.el('#mockups-chat-model').value || app.el('[data-testid="mockups-chat-model"]').value || opts.find((o) => o.selected)?.value || '');
  assert.deepEqual([editorMarkup(app).includes('data-testid="mockups-chat-model"'), opts.length > 1, value], [true, true, CODEX]);
});

test('#194 the chat\'s turn estimate names the screen\'s model, not Sonnet', async () => {
  const app = await editor();
  const head = String(app.el('[data-agent-chat-slot="head"]').innerHTML || '');
  assert.deepEqual([head.includes(CODEX), /sonnet/i.test(head)], [true, false]);
});

test('#194 a chat message sent without changing the model goes with the screen\'s model', async () => {
  const app = await editor();
  // every chat of the page shares the harness's one fake form and text box: each submit listener gets the text
  const input = app.el('[data-testid="agent-chat-input"]');
  for (const fn of app.el('[data-agent-chat-form]').listeners.submit || []) {
    input.value = 'Bigger title';
    fn({ type: 'submit', preventDefault() {}, stopPropagation() {} });
  }
  await app.settle(20);
  const args = strings(app.callsTo('sendMockupChat')[0] || []);
  assert.deepEqual([args.includes('Bigger title'), args.includes(CODEX)], [true, true]);
});

// ---- review follow-ups: the dialog -----------------------------------------------------------------------

const DESIGNER_LS = 'craftorio.mockups.designer';
const envWith = (over) => async () => ENV.map((e) => ({ ...e, ...(over[e.id] || {}) }));
const MISSING = { path: null, connected: false };

test('#194 New mockup opens while the CLIs\' state is still loading; the missing CLI turns disabled when it arrives', async () => {
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  const app = await mockups({ api: { envDetails: () => pending } });
  await openNew(app);
  const before = [optionsOf(app, 'mockups-new-provider').length, valueOf(app, 'mockups-new-model')];
  release(JSON.parse(JSON.stringify(ENV)));
  await app.settle(20);
  assert.deepEqual([...before, providerOption(app, 'grok')?.disabled ?? null], [3, FABLE, true]);
});

test('#194 choosing Codex then Claude again selects claude-fable-5-2', async () => {
  const app = await mockups();
  await openNew(app);
  await chooseProvider(app, 'codex');
  await chooseProvider(app, 'claude');
  assert.deepEqual([isProvider(valueOf(app, 'mockups-new-provider'), 'claude'), valueOf(app, 'mockups-new-model')], [true, FABLE]);
});

test('#194 with Claude not installed, New mockup opens on the first ready CLI with its default model and estimate', async () => {
  const app = await mockups({ api: { envDetails: envWith({ claude: MISSING }) } });
  await openNew(app);
  assert.deepEqual(
    [isProvider(valueOf(app, 'mockups-new-provider'), 'codex'), valueOf(app, 'mockups-new-model'), estimateLine(app).includes(CODEX)],
    [true, CODEX, true],
  );
});

test('#194 with Claude not signed in, New mockup opens on the first ready CLI', async () => {
  const app = await mockups({ api: { envDetails: envWith({ claude: { connected: false } }) } });
  await openNew(app);
  assert.deepEqual([isProvider(valueOf(app, 'mockups-new-provider'), 'codex'), valueOf(app, 'mockups-new-model')], [true, CODEX]);
});

test('#194 a remembered CLI that is no longer installed gives way to the first ready CLI', async () => {
  const app = await mockups({ storage: { [DESIGNER_LS]: JSON.stringify({ p1: { provider: 'grok', model: 'grok-4.7' } }) } });
  await openNew(app);
  assert.deepEqual([isProvider(valueOf(app, 'mockups-new-provider'), 'claude'), valueOf(app, 'mockups-new-model')], [true, FABLE]);
});

test('#194 with no CLI ready, New mockup keeps the choice as it was', async () => {
  const app = await mockups({ api: { envDetails: envWith({ claude: MISSING, codex: MISSING, grok: MISSING }) } });
  await openNew(app);
  assert.deepEqual([isProvider(valueOf(app, 'mockups-new-provider'), 'claude'), valueOf(app, 'mockups-new-model')], [true, FABLE]);
});

test('#194 "Mock this card" uses the project\'s remembered choice', async () => {
  const app = await mockups({ storage: { [DESIGNER_LS]: JSON.stringify({ p1: { provider: 'codex', model: CODEX } }) } });
  await app.run("MockupsActions.fromCard({ projectId: 'p1', cardId: 'c1', title: 'Checkout', text: 'A checkout page' })");
  await app.settle(10);
  const args = strings(app.callsTo('createMockupScreen')[0] || []);
  assert.deepEqual([args.includes('Checkout'), args.includes(CODEX), args.some((s) => isProvider(s, 'codex'))], [true, true, true]);
});

test('#194 "Mock this card" with nothing remembered uses claude / claude-fable-5-2', async () => {
  const app = await mockups();
  await app.run("MockupsActions.fromCard({ projectId: 'p1', cardId: 'c1', title: 'Checkout', text: 'A checkout page' })");
  await app.settle(10);
  const args = strings(app.callsTo('createMockupScreen')[0] || []);
  assert.deepEqual([args.includes('Checkout'), args.includes(FABLE), args.some((s) => isProvider(s, 'claude'))], [true, true, true]);
});

// ---- review follow-ups: the editor's chat ----------------------------------------------------------------

async function sendChat(app, message) {
  const input = app.el('[data-testid="agent-chat-input"]');
  for (const fn of app.el('[data-agent-chat-form]').listeners.submit || []) {
    input.value = message;
    fn({ type: 'submit', preventDefault() {}, stopPropagation() {} });
  }
  await app.settle(20);
  return strings(app.callsTo('sendMockupChat').at(-1) || []);
}
const chatModelValue = (app) => String(app.el('#mockups-chat-model').value || chatModelOptions(app).find((o) => o.selected)?.value || '');

test('#194 changing the chat\'s model sends the next turn with that provider and model, and the estimate names it', async () => {
  const app = await editor();
  await choose(app, 'mockups-chat-model', OPUS);
  const head = String(app.el('[data-agent-chat-slot="head"]').innerHTML || '');
  const args = await sendChat(app, 'Bigger title');
  assert.deepEqual(
    [args.includes(OPUS), args.some((s) => isProvider(s, 'claude')), args.includes(CODEX), head.includes(OPUS)],
    [true, true, false, true],
  );
});

// the editor draws its chat before the app's CLI state (state.cliTools) arrives: the select must follow it
test('#194 the chat\'s model select shows a CLI that is not installed as a disabled group with the reason, once the CLIs\' state arrives', async () => {
  const app = await editor();
  const groups = [...editorMarkup(app).matchAll(/<optgroup\b([^>]*)>/g)].map(([, attrs]) => attrs);
  const grok = groups.find((a) => /grok/i.test(a)) || '';
  assert.deepEqual([/\bdisabled\b/.test(grok), /not installed/i.test(grok)], [true, true]);
});

test('#194 a screen made before #194 (no designer_model) chats with the chat-edit model and sends it', async () => {
  const { designer_provider: _p, designer_model: _m, ...old } = SCREEN;
  const app = await editor({ api: { listMockups: async () => [{ ...old }] } });
  const value = chatModelValue(app);
  const args = await sendChat(app, 'Bigger title');
  assert.deepEqual([/sonnet/i.test(value), args.includes(value), args.includes(CODEX)], [true, true, false]);
});

test('#194 a first editor load that fails does not pin the model: the next load reads the screen\'s', async () => {
  let calls = 0;
  let show = null;
  const app = await editor({
    api: {
      listMockups: async () => { calls += 1; if (calls === 1) throw new Error('offline'); return [{ ...SCREEN }]; },
      onMockupsWindowShow: (cb) => { show = cb; },
    },
  });
  show?.({ projectId: 'p1', slug: 'home' });
  await app.settle(20);
  const args = await sendChat(app, 'Bigger title');
  assert.deepEqual([calls >= 2, chatModelValue(app), args.includes(CODEX)], [true, CODEX, true]);
});

// ---- i18n ------------------------------------------------------------------------------------------------

const catalogue = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, 'packages', 'shared', 'i18n', file), 'utf8'));
const hasText = (cat, s) => Object.values(cat).some((v) => (typeof v === 'string' ? v : JSON.stringify(v)).includes(s));

test('#194 en.json has "Recommended for mockups"', () => {
  assert.equal(hasText(catalogue('en.json'), RECOMMENDED), true);
});

test('#194 pt-BR.json has "Recomendado para mockups"', () => {
  assert.equal(hasText(catalogue('pt-BR.json'), 'Recomendado para mockups'), true);
});
