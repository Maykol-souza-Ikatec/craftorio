// #405 The Roadmap header's counters say which number is a total and which is what is left, the
// Product Owner proposal is a header button opening a drawer with a labelled field, and the header's
// primary action on an empty roadmap is "Plan Backlog issues". Acceptance tests written before the code.
//
// Harness: the one of renderer-roadmap-header-750.test.js: backlog-roadmap.js in its vm sandbox
// (test/roadmap-status-helpers.js loadRoadmap), with term-dock.js, backlog-live.js (statsHtml, the
// numbers band) and packages/shared/roadmap-summary.js beside it. The seam is BacklogRoadmap.html(data,
// rerender, view) read as markup, and BacklogRoadmap.onClick for the header's buttons. English unless
// a test says otherwise.
//
// Assumed (chosen here, the code implements them):
// - a stat column keeps data-testid="roadmap-stat" with its roadmap-stat-label; the columns read in
//   English "Planned" (items still to run), "Done" (value: the done items, detail "in N stage(s)"),
//   "Forecast" and "Spent"; no column is labelled a bare "Stages" or "Left";
// - Forecast with nothing planned reads "No planned items" (never a bare "—");
// - Spent always shows its unit (with costs in dollars: "$", e.g. "$0.00"), never a bare "—";
// - the proposal: a header button data-testid="rm-proposal-open" reading "Ask the Product Owner for a
//   proposal"; clicking it (BacklogRoadmap.onClick) makes the next html() hold the drawer
//   data-testid="rm-proposal-drawer" with the textarea #rm-proposal, a visible <label for="rm-proposal">
//   and the unchanged data-rm="replace" / data-rm="propose" buttons; no <details class="rm-import"> left;
// - on an empty roadmap the header row's only primary button reads "Plan Backlog issues"
//   (data-testid="roadmap-plan-backlog"); nothing in the roadmap header reads "New issue".
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('vm');
const H = require('../roadmap-status-helpers');

const SUMMARY = ['..', '..', '..', 'packages', 'shared', 'roadmap-summary.js'];
const VIEW = { showAll: true, since: '24h' };

function load() {
  const out = H.loadRoadmap();
  out.sandbox.state.settings = { costUnit: 'dollars' }; // #143: the costs in US$
  out.sandbox.navigator = { platform: 'linux' };
  out.sandbox.api.platform = 'linux';
  vm.runInContext(H.read('term-dock.js'), out.sandbox);
  vm.runInContext(H.read('views', 'backlog', 'backlog-live.js'), out.sandbox);
  if (H.exists(...SUMMARY)) vm.runInContext(H.read(...SUMMARY), out.sandbox);
  return out;
}
function lang(t, out, code) {
  out.sandbox.I18n.setLanguage(code);
  t.after(() => out.sandbox.I18n.setLanguage('en'));
}

const recent = H.iso(H.NOW - H.HOUR);
const it = (id, status, n, extra = {}) => H.item(id, status, n, `Issue ${n}`, { origin: recent, ...extra });
const data = (roadmap) => ({ roadmap: { state: 'planned', stages: [], ...roadmap }, issues: [1, 2, 3].map((n) => ({ number: n, title: `Issue ${n}`, labels: [] })), epics: [] });
const EMPTY = () => data({ state: 'planned', stages: [] });
// finished: 2 done items in 1 stage, $2.50 spent
const FINISHED = () => data({ state: 'done', stages: [{ id: 'st1', name: '', note: '', items: [it('i1', 'done', 1, { actualUsd: 1.5 }), it('i2', 'done', 2, { actualUsd: 1 })] }] });
// planned, nothing spent, no estimate
const NOTHING_SPENT = () => data({ state: 'planned', stages: [{ id: 'st1', name: '', note: '', items: [it('i1', 'planned', 1), it('i2', 'planned', 2)] }] });

// ---- markup readers (primitives only leave them) ----
const html = (out, d) => out.R.html(d, () => {}, VIEW);
const hasClass = (e, c) => String(e.attrs.class || '').split(/\s+/).includes(c);
const byTestId = (markup, id) => H.findAll(markup, (e) => e.attrs['data-testid'] === id);
function headOf(markup) {
  const heads = H.findAll(markup, (e) => hasClass(e, 'rm-head'));
  assert.equal(heads.length, 1, 'one rm-head card');
  return heads[0].outer;
}
function rowOf(markup) {
  const row = H.findAll(headOf(markup), (e) => hasClass(e, 'rm-head-row'))[0];
  assert.ok(row, 'an rm-head-row band');
  return row.outer;
}
// each stat column as [label, full text]
function columns(markup) {
  const band = byTestId(headOf(markup), 'roadmap-stats')[0];
  assert.ok(band, 'the numbers band (roadmap-stats)');
  return byTestId(band.outer, 'roadmap-stat').map((c) => [H.visibleText(byTestId(c.outer, 'roadmap-stat-label')[0]?.inner ?? ''), H.textNodes(c.inner).join(' ')]);
}
function column(markup, label) {
  const cols = columns(markup);
  const col = cols.find(([l]) => l === label);
  assert.ok(col, `a "${label}" column in ${JSON.stringify(cols)}`);
  return col[1];
}

// ---------- the counters ----------

test('#405 empty roadmap: Forecast reads "No planned items", no bare "—", no "0 stages" beside a total "Stages"', () => {
  const page = html(load(), EMPTY());
  const forecast = column(page, 'Forecast');
  assert.match(forecast, /No planned items/, forecast);
  assert.equal(forecast.includes('—'), false, forecast);
  const labels = columns(page).map(([l]) => l);
  assert.deepEqual(labels.filter((l) => l === 'Stages' || l === 'Left'), [], `ambiguous labels in ${JSON.stringify(labels)}`);
  assert.equal(/\b0 stages\b/.test(H.visibleText(headOf(page))), false, H.visibleText(headOf(page)));
});

test('#405 finished roadmap (2 items done in 1 stage): "Planned 0", "Done 2 … in 1 stage", never "0 items in 0 stages"', () => {
  const page = html(load(), FINISHED());
  assert.match(column(page, 'Planned'), /^Planned 0\b/);
  assert.match(column(page, 'Done'), /^Done 2\b.*\bin 1 stage\b/);
  assert.match(column(page, 'Forecast'), /No planned items/);
  const text = H.visibleText(headOf(page));
  assert.equal(/0 items in 0 stages|\bin 0 stages\b/.test(text), false, text);
});

test('#405 Spent shows its unit: "$0.00"-like with nothing spent (no bare "—"), "$2.50" once spent', () => {
  const out = load();
  const none = column(html(out, NOTHING_SPENT()), 'Spent');
  assert.match(none, /^Spent \$\s?0([.,]00)?\b/, none);
  assert.equal(none.includes('—'), false, none);
  assert.match(column(html(out, FINISHED()), 'Spent'), /\$2\.50/);
});

// ---------- the Product Owner proposal ----------

test('#405 the header has "Ask the Product Owner for a proposal" (rm-proposal-open); the old <details> at the page end is gone', () => {
  const page = html(load(), NOTHING_SPENT());
  const open = byTestId(headOf(page), 'rm-proposal-open')[0];
  assert.ok(open, 'an rm-proposal-open control in rm-head');
  assert.deepEqual([open.name, H.visibleText(open.inner)], ['button', 'Ask the Product Owner for a proposal']);
  assert.equal(H.findAll(page, (e) => e.name === 'details' && hasClass(e, 'rm-import')).length, 0, 'no details.rm-import');
  assert.equal(/Product Owner proposal…/.test(page), false, 'no "Product Owner proposal…" summary');
  assert.equal(H.findAll(page, (e) => e.attrs.id === 'rm-proposal').length, 0, 'no proposal field before the drawer opens');
});

test('#405 the button opens the drawer (rm-proposal-drawer): #rm-proposal with a visible <label for>, Replace and Add kept', async () => {
  const out = load();
  const d = NOTHING_SPENT();
  const { ctx } = H.makeCtx();
  await out.R.onClick(H.clickOn(headOf(html(out, d)), (e) => e.attrs['data-testid'] === 'rm-proposal-open'), ctx, d);
  const drawer = byTestId(html(out, d), 'rm-proposal-drawer')[0];
  assert.ok(drawer, 'the rm-proposal-drawer is drawn after the click');
  const field = H.findAll(drawer.outer, (e) => e.name === 'textarea' && e.attrs.id === 'rm-proposal');
  assert.equal(field.length, 1, 'one textarea#rm-proposal in the drawer');
  const labels = H.findAll(drawer.outer, (e) => e.name === 'label' && e.attrs.for === 'rm-proposal').map((e) => H.visibleText(e.inner));
  assert.equal(labels.length, 1, 'one <label for="rm-proposal">');
  assert.ok(labels[0].length > 0, 'the label has visible text');
  assert.deepEqual(['replace', 'propose'].map((id) => H.findAll(drawer.outer, (e) => e.name === 'button' && e.attrs['data-rm'] === id).length), [1, 1]);
});

// ---------- the primary action ----------

test('#405 empty roadmap: the header\'s primary action is "Plan Backlog issues"; no "New issue" in the roadmap header', () => {
  const page = html(load(), EMPTY());
  const primary = H.findAll(rowOf(page), (e) => e.name === 'button' && hasClass(e, 'primary')).map((e) => [H.visibleText(e.inner), e.attrs['data-testid'] || '']);
  assert.deepEqual(primary, [['Plan Backlog issues', 'roadmap-plan-backlog']]);
  assert.equal(/New issue/.test(H.visibleText(headOf(page))), false, H.visibleText(headOf(page)));
});

// ---------- after the code (test step): closing the drawer, the plan action, Done and disabled stages ----------

async function openDrawer(out, d, ctx) {
  await out.R.onClick(H.clickOn(headOf(html(out, d)), (e) => e.attrs['data-testid'] === 'rm-proposal-open'), ctx, d);
  assert.equal(byTestId(html(out, d), 'rm-proposal-drawer').length, 1, 'the drawer is open');
}

test('#405 the drawer\'s close button (✕) closes it: the next draw has no drawer and no #rm-proposal', async () => {
  const out = load();
  const d = NOTHING_SPENT();
  const { ctx } = H.makeCtx();
  await openDrawer(out, d, ctx);
  const drawer = byTestId(html(out, d), 'rm-proposal-drawer')[0];
  await out.R.onClick(H.clickOn(drawer.outer, (e) => e.name === 'button' && 'data-rm-proposal-close' in e.attrs), ctx, d);
  const page = html(out, d);
  assert.equal(byTestId(page, 'rm-proposal-drawer').length, 0, 'no drawer after ✕');
  assert.equal(H.findAll(page, (e) => e.attrs.id === 'rm-proposal').length, 0, 'no field after ✕');
});

test('#405 a proposal added from the drawer is sent unchanged (merge) and the drawer closes', async () => {
  const out = load();
  const sent = [];
  out.sandbox.document.querySelector = (sel) => (sel === '#rm-proposal' ? { value: ' {"stages":[]} ', focus: () => {} } : null);
  out.sandbox.api.proposeRoadmap = async (...args) => { sent.push(JSON.stringify(args)); return { roadmap: { state: 'planned', stages: [] }, dropped: [] }; };
  const d = NOTHING_SPENT();
  const { ctx, calls } = H.makeCtx();
  await openDrawer(out, d, ctx);
  const drawer = byTestId(html(out, d), 'rm-proposal-drawer')[0];
  await out.R.onClick(H.clickOn(drawer.outer, (e) => e.name === 'button' && e.attrs['data-rm'] === 'propose'), ctx, d);
  assert.deepEqual(sent, ['["p1",{"stages":[]},false]']);
  assert.equal(calls.data.length, 1, 'the new roadmap is handed to the screen');
  assert.equal(byTestId(html(out, d), 'rm-proposal-drawer').length, 0, 'the drawer closed once applied');
});

test('#405 an invalid proposal keeps the drawer open (the owner fixes the text)', async () => {
  const out = load();
  out.sandbox.document.querySelector = (sel) => (sel === '#rm-proposal' ? { value: '{not json', focus: () => {} } : null);
  const d = NOTHING_SPENT();
  const { ctx } = H.makeCtx();
  await openDrawer(out, d, ctx);
  const drawer = byTestId(html(out, d), 'rm-proposal-drawer')[0];
  await out.R.onClick(H.clickOn(drawer.outer, (e) => e.name === 'button' && e.attrs['data-rm'] === 'propose'), ctx, d);
  assert.equal(byTestId(html(out, d), 'rm-proposal-drawer').length, 1, 'still open after the JSON error');
});

test('#405 "Plan Backlog issues" takes the owner to the Backlog board', async () => {
  const out = load();
  const d = EMPTY();
  const { ctx } = H.makeCtx();
  let boards = 0;
  ctx.showBoard = () => { boards += 1; };
  await out.R.onClick(H.clickOn(rowOf(html(out, d)), (e) => e.attrs['data-testid'] === 'roadmap-plan-backlog'), ctx, d);
  assert.equal(boards, 1);
});

test('#405 a roadmap with a stage has no "Plan Backlog issues" action', () => {
  assert.equal(byTestId(html(load(), NOTHING_SPENT()), 'roadmap-plan-backlog').length, 0);
});

test('#405 Done counts only the stages not disabled; Planned counts what is left, "in 1 stage"', () => {
  const d = data({ state: 'planned', stages: [
    { id: 'st1', name: '', note: '', items: [it('i1', 'done', 1), it('i2', 'planned', 2)] },
    { id: 'st2', name: '', note: '', disabled: true, items: [it('i3', 'done', 3)] },
  ] });
  const page = html(load(), d);
  assert.match(column(page, 'Done'), /^Done 1\b.*\bin 1 stage\b/);
  assert.match(column(page, 'Planned'), /^Planned 1 item\b.*\bin 1 stage\b/);
});

// ---------- pt-BR ----------

test('#405 pt-BR: the new header words are translated (no English proposal button, plan action or "No planned items")', (t) => {
  const out = load();
  lang(t, out, 'pt-BR');
  const emptyHead = headOf(html(out, EMPTY())); // the plan action and the empty Forecast
  const head = headOf(html(out, NOTHING_SPENT())); // the proposal button (a roadmap with a stage keeps it, #39)
  const open = byTestId(head, 'rm-proposal-open')[0];
  assert.ok(open, 'the rm-proposal-open button in pt-BR');
  const plan = byTestId(emptyHead, 'roadmap-plan-backlog')[0];
  assert.ok(plan, 'the roadmap-plan-backlog button in pt-BR');
  const [openText, planText] = [H.visibleText(open.inner), H.visibleText(plan.inner)];
  assert.deepEqual([openText.length > 0, planText.length > 0], [true, true]);
  for (const h of [emptyHead, head]) {
    const text = H.visibleText(h);
    assert.equal(/Ask the Product Owner|Plan Backlog issues|No planned items|\bPlanned\b|\bDone\b/.test(text), false, text);
  }
  const values = byTestId(emptyHead, 'roadmap-stat-value').map((e) => H.visibleText(e.inner));
  assert.deepEqual(values.filter((v) => v === '—'), [], JSON.stringify(values));
});
