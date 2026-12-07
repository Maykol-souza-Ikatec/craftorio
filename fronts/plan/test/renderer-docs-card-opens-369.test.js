// #369 the Documents card opens the document; the next step runs inside it. Acceptance tests written before the
// code: the real page in the renderer harness (packages/ui-kit/test/renderer-app-harness.js) with a fake window.api
// and a fake window.BacklogPO whose ask() records the request, in pt-BR unless a test says otherwise.
//
// The contract (read through the rendered page only):
// - a card's action area (`.docs-item-actions` inside `[data-testid="docs-item-card"]`) holds ONE button, its filled
//   (primary, class `primary`) one, whose visible label opens the document ("Abrir o plano", "Abrir a spec", "Abrir e
//   editar"…: it starts with "Abrir" in pt-BR); no card carries a step: no data-action="create-issues" (nor its label
//   "Criar épico e issues das fases"), no data-action="send-review" (nor "Enviar para revisão");
// - a click on that button (its own data-* attributes, delegated from #docs-list) opens the document in the editor
//   (readDoc of that document, #docs-editor's data-stage) and starts nothing: no BacklogPO.ask, no api.startRun;
// - an accepted plan with no issues opens with #331's plan sign-off in front: `[data-testid="signoff-preview"]` with
//   its issues (`signoff-issue`), its epic (`signoff-epic`) and its roadmap stage (`signoff-stage`), as at the plan's
//   approval gate (docs-signoff.js), without a write-doc run on it;
// - the card's line (`[data-testid="docs-item-detail"]`) says what comes next in words: "Próximo: …" (en "Next: …"),
//   for an accepted plan naming the issues and the roadmap ("Próximo: criar as issues e colocar no roadmap").
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, text } = require('@craftorio/ui-kit/test/renderer-app-harness');

// ---- fixtures ---------------------------------------------------------------------------------------
const PLANNED = '2026-12-01-offline-mode';
const SIGNED = '2026-12-01-export-csv';
const DRAFT = '2026-12-01-dark-mode';
const doc = (item, d, status) => ({ doc: d, file: `intents/${item}/${d}.md`, status, translation: null });
const ITEMS = [
  // plan-ready: intent accepted, spec signed off, plan accepted, no issue yet
  { item: PLANNED, stage: 'build', title: 'Offline mode', docs: [doc(PLANNED, 'intent', 'accepted'), doc(PLANNED, 'spec', 'signed off'), doc(PLANNED, 'plan', 'accepted')] },
  // spec-signed-off: no plan yet
  { item: SIGNED, stage: 'design', title: 'Export to CSV', docs: [doc(SIGNED, 'intent', 'accepted'), doc(SIGNED, 'spec', 'signed off')] },
  // draft-ready: the intent's draft waiting at its write-doc run's edit gate
  { item: DRAFT, title: 'Dark mode', docs: [doc(DRAFT, 'intent', 'draft')], runId: 'r2', runDoc: 'intent', runStatus: 'waiting', runStep: 'edit', gate: { step: 'edit' } },
];
const PLAN_MD = '# Plan: Offline mode\n\n## Order of work\n\n1. Sync engine\n2. Conflict screen\n';
const STATUS = { intent: 'accepted', spec: 'signed off', plan: 'accepted' };
const readDoc = async (_p, item, d) => ({
  item, doc: d, status: item === DRAFT ? 'draft' : STATUS[d],
  source: { file: `intents/${item}/${d}.md`, markdown: d === 'plan' ? PLAN_MD : `# ${d}\n\n## Problem\n\nText.\n` },
  translation: null,
});

// the Documents screen of p1 in `lang`; window.BacklogPO.ask records into app.asks
async function documents(lang = 'pt-BR') {
  const app = loadApp({
    storage: { 'craftorio.currentProject': 'p1' },
    api: {
      listProjects: async () => [{ id: 'p1', name: 'Project One', repo: 'https://github.com/o/r', folder: 'C:/repo' }],
      getSettings: async () => ({ lastProject: 'p1', developerMode: true }),
      listDocItems: async () => ITEMS.map((it) => ({ ...it })),
      listDocIntents: async () => [],
      readDoc,
      listDocChanges: async () => ({ changes: [], unreviewed: [], base: 'abc123' }),
      listActiveRuns: async () => [{ runId: 'r2', gates: [{ approval_id: 'a2', step_id: 'edit', edit: { agent: 'writer' } }] }],
      getBacklog: async () => ({ epics: [] }),
      getRoadmap: async () => ({ state: 'planned', stages: [] }),
      planSignoff: async () => null,
      startRun: async () => ({ runId: 'r9' }),
    },
  });
  await app.boot();
  app.sandbox.I18n.setLanguage(lang);
  app.asks = [];
  app.sandbox.BacklogPO = { ...(app.sandbox.BacklogPO || {}), ask: async (msg) => { app.asks.push(String(msg)); } };
  app.run("showView('docs')");
  await app.settle(20);
  return app;
}

// ---- reading the page -------------------------------------------------------------------------------
// each element whose opening tag carries `mark`, from its opening tag to its matching close
function elementsWith(html, mark) {
  const out = [];
  let from = 0;
  for (;;) {
    const at = html.indexOf(mark, from);
    if (at < 0) return out;
    const start = html.lastIndexOf('<', at);
    const tag = /^<([a-zA-Z][\w-]*)/.exec(html.slice(start))?.[1];
    if (!tag) { from = at + mark.length; continue; }
    const re = new RegExp(`<(/?)${tag}(?=[\\s>/])[^>]*>`, 'g');
    re.lastIndex = start;
    let depth = 0;
    let end = html.length;
    for (let m = re.exec(html); m; m = re.exec(html)) {
      if (m[1]) depth -= 1;
      else if (!m[0].endsWith('/>') && !/^<(input|img|br|hr)\b/i.test(m[0])) depth += 1;
      if (depth === 0) { end = m.index + m[0].length; break; }
    }
    out.push(html.slice(start, end));
    from = html.indexOf('>', at) + 1;
  }
}
const fragment = (html, mark) => elementsWith(html, mark)[0] || '';
function attrsOf(html) {
  const attrs = {};
  const open = html.slice(0, html.indexOf('>') + 1);
  for (const m of open.replace(/^<[\w-]+/, '').replace(/\/?>$/, '').matchAll(/([\w:-]+)(?:="([^"]*)")?/g)) attrs[m[1]] = m[2] ?? '';
  return attrs;
}

// a card as primitives: its action area's buttons ({ label, primary, attrs }), its data-action ids, its line, its text
function cardOf(app, item) {
  const html = elementsWith(String(app.el('#docs-list').innerHTML || ''), 'data-testid="docs-item-card"')
    .find((c) => attrsOf(c)['data-item'] === item) || '';
  const area = fragment(html, 'docs-item-actions');
  const list = elementsWith(area, '<button').map((b) => {
    const attrs = attrsOf(b);
    return { label: text(b).trim(), primary: String(attrs.class || '').split(/\s+/).includes('primary'), attrs };
  });
  return {
    found: html !== '',
    buttons: list,
    primary: list.find((b) => b.primary) || null,
    actions: elementsWith(html, 'data-action="').map((x) => attrsOf(x)['data-action']).filter(Boolean),
    detail: text(fragment(html, 'data-testid="docs-item-detail"')).trim(),
    text: text(html),
  };
}

// clicks a card's button through #docs-list with that button's own data-* attributes
async function press(app, button) {
  const dataset = {};
  for (const [k, v] of Object.entries(button?.attrs || {})) {
    if (k.startsWith('data-')) dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = v;
  }
  await app.click('#docs-list', { dataset });
  await app.settle(20);
}
const reads = (app) => app.callsTo('readDoc').map(([, item, d]) => `${item}/${d}`);
// every element's markup the page holds now (the editor's gate box, its head, the list)
const pageHtml = (app) => [...app.elements.values(), ...app.created].map((e) => String(e.innerHTML || '')).join('\n');

// ---- the plan-ready card ----------------------------------------------------------------------------
test('#369 an accepted plan\'s card has one filled button and it opens the plan ("Abrir…"), no create-issues', async () => {
  const app = await documents();
  const card = cardOf(app, PLANNED);
  assert.equal(card.found, true, 'no card for the accepted plan');
  assert.equal(card.actions.includes('create-issues'), false, `card actions: ${card.actions.join(', ')}`);
  assert.equal(card.text.includes('Criar épico e issues das fases'), false, `card text: ${card.text}`);
  assert.equal(card.buttons.length, 1, `buttons: ${card.buttons.map((b) => b.label).join(' | ')}`);
  assert.equal(card.primary?.label || '', card.buttons[0]?.label || '', 'the only button is not the filled one');
  assert.match(card.primary?.label || '', /^Abrir\b/, `primary label: ${card.primary?.label}`);
  assert.match(card.primary?.label || '', /plano/i, `primary label: ${card.primary?.label}`);
});

test('#369 an accepted plan\'s card in English: its one button reads Open…, no Create epic and phase issues', async () => {
  const app = await documents('en');
  const card = cardOf(app, PLANNED);
  assert.equal(card.text.includes('Create epic and phase issues'), false, `card text: ${card.text}`);
  assert.equal(card.buttons.length, 1, `buttons: ${card.buttons.map((b) => b.label).join(' | ')}`);
  assert.match(card.primary?.label || '', /^Open\b/, `primary label: ${card.primary?.label}`);
});

test('#369 the accepted plan\'s card opens the plan in the editor and starts nothing (no PO request, no run)', async () => {
  const app = await documents();
  await press(app, cardOf(app, PLANNED).primary);
  assert.deepEqual(app.asks, [], 'the card asked the Product Owner');
  assert.equal(app.callsTo('startRun').length, 0, 'the card started a run');
  assert.equal(reads(app).includes(`${PLANNED}/plan`), true, `readDoc calls: ${reads(app).join(', ')}`);
  assert.equal(String(app.el('#docs-editor').dataset.stage || ''), 'plan');
  assert.equal(app.el('#docs-editor-area').classList.contains('hidden'), false, 'the editor is hidden');
});

test('#369 the accepted plan opens with #331\'s plan sign-off in front: its issues, its epic and its roadmap stage', async () => {
  const app = await documents();
  await press(app, cardOf(app, PLANNED).primary);
  await app.settle(20);
  const signoff = fragment(pageHtml(app), 'data-testid="signoff-preview"');
  assert.notEqual(signoff, '', 'no plan sign-off (signoff-preview) in the editor');
  assert.equal((signoff.match(/data-testid="signoff-issue"/g) || []).length, 2, 'not one issue per step of the plan');
  assert.equal(text(signoff).includes('Sync engine'), true, `sign-off text: ${text(signoff)}`);
  assert.equal(signoff.includes('data-testid="signoff-epic"'), true, 'no epic in the sign-off');
  assert.equal(signoff.includes('data-testid="signoff-stage"'), true, 'no roadmap stage in the sign-off');
  assert.deepEqual(app.asks, [], 'opening the plan asked the Product Owner');
});

test('#369 the accepted plan\'s card says what comes next in words: "Próximo:" creating the issues and the roadmap', async () => {
  const app = await documents();
  const { detail } = cardOf(app, PLANNED);
  assert.equal(detail.includes('Próximo:'), true, `detail: ${detail}`);
  assert.match(detail, /issues/i, `detail: ${detail}`);
  assert.match(detail, /roadmap/i, `detail: ${detail}`);
});

test('#369 in English the accepted plan\'s line reads "Next:" with the issues and the roadmap', async () => {
  const app = await documents('en');
  const { detail } = cardOf(app, PLANNED);
  assert.equal(detail.includes('Next:'), true, `detail: ${detail}`);
  assert.match(detail, /issues/i, `detail: ${detail}`);
  assert.match(detail, /roadmap/i, `detail: ${detail}`);
});

// ---- the other cards that ran a step from the list --------------------------------------------------
test('#369 a draft at its edit gate: no Send for review on the card, its one button opens the draft', async () => {
  const app = await documents();
  const card = cardOf(app, DRAFT);
  assert.equal(card.found, true, 'no card for the draft');
  assert.equal(card.actions.includes('send-review'), false, `card actions: ${card.actions.join(', ')}`);
  assert.equal(card.text.includes('Enviar para revisão'), false, `card text: ${card.text}`);
  assert.equal(card.buttons.length, 1, `buttons: ${card.buttons.map((b) => b.label).join(' | ')}`);
  assert.match(card.primary?.label || '', /^Abrir\b/, `primary label: ${card.primary?.label}`);
  await press(app, card.primary);
  assert.equal(reads(app).includes(`${DRAFT}/intent`), true, `readDoc calls: ${reads(app).join(', ')}`);
  assert.equal(app.callsTo('resolveApproval').length, 0, 'the card answered the edit gate');
  assert.equal(app.callsTo('startRun').length, 0, 'the card started a run');
});

test('#369 a signed-off spec without a plan: no create-issues on the card, its one button opens the spec', async () => {
  const app = await documents();
  const card = cardOf(app, SIGNED);
  assert.equal(card.found, true, 'no card for the signed-off spec');
  assert.equal(card.actions.includes('create-issues'), false, `card actions: ${card.actions.join(', ')}`);
  assert.equal(card.buttons.length, 1, `buttons: ${card.buttons.map((b) => b.label).join(' | ')}`);
  assert.match(card.primary?.label || '', /^Abrir\b/, `primary label: ${card.primary?.label}`);
  await press(app, card.primary);
  assert.equal(reads(app).includes(`${SIGNED}/spec`), true, `readDoc calls: ${reads(app).join(', ')}`);
  assert.deepEqual(app.asks, [], 'the card asked the Product Owner');
  assert.equal(app.callsTo('startRun').length, 0, 'the card started a run');
});
