// #213: on the Roadmap, a station's pill (the run is at it: Running, "Round 2", Waiting for you, Failed, Stopped) is
// wider than its column, and the next station's track line (`.rm-station::before`, absolute) was painted over the
// pill's text. Acceptance tests, written before the fix:
// - backlog.css: the pill stacks above every station's track (its own z-index, below the hover card's), for every
//   state, and no state rule takes it back under the track;
// - backlog.css: the pill never overflows its column (max-width: 100%) and its label is cut with an ellipsis on one
//   line (the element that holds the text: the pill itself when it is not a flex box, else its label span);
// - backlog.css: the waiting pill keeps its amber look;
// - the rendered lane (backlog-roadmap.js in its sandbox, roadmap-status-helpers.js): the pill's full label is in its
//   tooltip (the station's hover card `role="tooltip"`, or the pill's own title), in en and pt-BR ("Esperando você").
// Not testable here: the real widths (whether "Esperando você" shows whole at a normal width), the painted result.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const I18n = require('@craftorio/shared/i18n');
const H = require('../roadmap-status-helpers');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const CSS_FILE = path.join(ROOT, 'fronts', 'build', 'views', 'backlog', 'backlog.css');
const FEATURE = 'feature.yaml';

test.afterEach(() => I18n.setLanguage('en'));

// ---- backlog.css, read as rules (comments out; the innermost rules, so @media / @container bodies count too) ----

function cssRules() {
  const css = fs.readFileSync(CSS_FILE, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = m[1].trim().split(',').map((s) => s.trim().replace(/\s*>\s*/g, ' > ').replace(/\s+/g, ' ')).filter(Boolean);
    const decls = {};
    for (const d of m[2].split(';')) {
      const i = d.indexOf(':');
      if (i > 0) decls[d.slice(0, i).trim().toLowerCase()] = d.slice(i + 1).trim().replace(/\s*!important$/, '');
    }
    rules.push({ selectors, decls });
  }
  return rules;
}
// the declarations of every rule with exactly this selector, merged in source order
function declsOf(rules, selector) {
  const out = {};
  for (const r of rules) if (r.selectors.includes(selector)) Object.assign(out, r.decls);
  return out;
}
const zOf = (v) => (v == null || v === 'auto' ? null : Number(v));

test('backlog.css (#213): a station pill is painted above the track lines of the stations around it, below the hover card', () => {
  const rules = cssRules();
  const pill = declsOf(rules, '.rm-st-pill');
  const track = declsOf(rules, '.rm-station::before');
  const station = declsOf(rules, '.rm-station');
  const who = declsOf(rules, '.rm-st-who');
  const pillZ = zOf(pill['z-index']);
  const trackZ = zOf(track['z-index']);
  // either the pill has its own positive layer, or the track goes behind (negative z-index) inside an isolated station
  const pillAbove = ['relative', 'absolute', 'sticky'].includes(pill.position) && pillZ != null && pillZ >= 1;
  const trackBehind = trackZ != null && trackZ < 0 && (station.isolation === 'isolate' || zOf(station['z-index']) != null);
  assert.equal(pillAbove || trackBehind, true, `.rm-st-pill { position: ${pill.position}; z-index: ${pill['z-index']} } / .rm-station::before { z-index: ${track['z-index']} }: the next station's track is drawn over the pill`);
  if (pillAbove && trackZ != null) assert.equal(trackZ < pillZ, true, 'the track stays under the pill');
  if (pillAbove) assert.equal(pillZ < Number(who['z-index']), true, 'the hover card (.rm-st-who) still opens over the pill');
});

test('backlog.css (#213): no state of the pill (running, waiting, failed, idle) and no track rule brings the line back over the pill', () => {
  const rules = cssRules();
  const pillZ = zOf(declsOf(rules, '.rm-st-pill')['z-index']);
  for (const r of rules) {
    const z = zOf(r.decls['z-index']);
    if (z == null) continue;
    for (const s of r.selectors) {
      if (/^\.rm-st-pill[^ ]+$/.test(s)) { // a state of the pill itself (.rm-st-pill.pill-running, .rm-st-pill:hover…)
        assert.equal(pillZ != null && z >= 1, true, `${s} { z-index: ${z} } puts a pill state back at the track's level`);
      }
      if (/\.rm-station[^ ]*::before$/.test(s) && pillZ != null) {
        assert.equal(z < pillZ, true, `${s} { z-index: ${z} } draws a track over the pill`);
      }
    }
  }
  // the states share the base rule: a pill state is never positioned static (which would drop its z-index)
  for (const state of ['.rm-st-pill.pill-running', '.rm-st-pill.pill-failed', '.rm-st-pill.pill-idle', '.rm-st-pill.rm-pill-waiting']) {
    assert.notEqual(declsOf(rules, state).position, 'static', `${state} is static`);
  }
});

test('backlog.css (#213): the pill fits its column and its label is cut with an ellipsis on one line', () => {
  const rules = cssRules();
  const pill = declsOf(rules, '.rm-st-pill');
  assert.equal(pill['max-width'], '100%', '.rm-st-pill { max-width: 100% } keeps it inside its column');
  const flex = /flex/.test(pill.display || '');
  // the ellipsis works on the element whose own line holds the text: a flex pill cuts its label span, not itself
  const holders = flex
    ? rules.filter((r) => r.selectors.some((s) => /^\.rm-st-pill[^ ]* (> )?[^ ]+$/.test(s))) // its label: .rm-st-pill > span, .rm-st-pill [data-testid=…]
    : rules.filter((r) => r.selectors.includes('.rm-st-pill'));
  const d = Object.assign({}, ...holders.map((r) => r.decls));
  assert.deepEqual([d['white-space'], d.overflow, d['text-overflow']], ['nowrap', 'hidden', 'ellipsis'],
    flex ? 'the pill is a flex box: its label (e.g. .rm-st-pill > span) needs white-space: nowrap; overflow: hidden; text-overflow: ellipsis'
      : '.rm-st-pill needs white-space: nowrap; overflow: hidden; text-overflow: ellipsis');
});

test('backlog.css (#213): the waiting pill keeps its amber look', () => {
  const waiting = declsOf(cssRules(), '.rm-st-pill.rm-pill-waiting');
  assert.deepEqual([waiting['border-color'], waiting.background, waiting.color], ['var(--amber)', 'var(--amber)', 'var(--bg)']);
});

// ---- the rendered lane: the pill's full label is in its tooltip ---------------------------------------------------

function wfEntry(file) {
  const { loadWorkflow } = require('@craftorio/engine/engine/workflow');
  const wf = loadWorkflow(path.join(ROOT, 'workflows', file));
  return {
    file, name: wf.metadata?.name || file, inputs: wf.inputs || {}, outputs: wf.outputs || {}, groups: wf.groups || [],
    agents: Object.fromEntries(Object.entries(wf.agents || {}).map(([k, a]) => [k, { provider: a.provider, model: a.model }])),
    steps: wf.steps.map((s) => ({ ...s, type: s.type || 'agent', agent: s.agents ? s.agents.join(' · ') : s.agent || null })),
  };
}
async function ready(lang) {
  I18n.setLanguage(lang);
  const loaded = H.loadRoadmap({ listWorkflows: async () => [wfEntry(FEATURE)] });
  loaded.R.html(H.roadmapOf([]), () => {});
  await H.settle();
  await H.settle();
  return loaded;
}
const dev = () => [{ agent: 'developer', provider: 'claude', model: 'claude-sonnet-5', cost: 0.1, durationMs: 1000 }];
const step = (id, status, at, extra = {}) => ({ step: id, status, ts: H.iso(at), agents: dev(), ...(status === 'running' || status === 'waiting' ? {} : { durationMs: 5 * H.MIN }), ...extra });
function waitingRoadmap() {
  const start = H.NOW - 20 * H.MIN;
  const run = H.run({ status: 'running', waiting: true, workflow: FEATURE, startedAt: H.iso(start), groups: wfEntry(FEATURE).groups,
    progress: [step('develop', 'done', start), step('developer_check', 'waiting', start + 5 * H.MIN, { type: 'human_approval', agents: [] })] });
  const x = { id: 'a', status: 'running', waiting: true, workflow: FEATURE, workflowName: 'feature', inputs: {}, mock: false,
    issues: [H.ref(164, 'Issue a')], origin: H.iso(H.NOW - H.HOUR), runId: 'run-a', runs: ['run-a'], error: null, run };
  return { roadmap: { state: 'running', stages: [{ id: 'st1', name: '', note: '', items: [x] }] }, issues: [] };
}
// a run back in Develop after a review: its second time there, the pill says the round
function roundTwoRoadmap() {
  const start = H.NOW - 20 * H.MIN;
  const run = H.run({ status: 'running', workflow: FEATURE, startedAt: H.iso(start), groups: wfEntry(FEATURE).groups,
    progress: [step('develop', 'done', start), step('code_review', 'done', start + 5 * H.MIN), step('develop', 'running', start + 10 * H.MIN, { visit: 2 })] });
  const x = { id: 'a', status: 'running', workflow: FEATURE, workflowName: 'feature', inputs: {}, mock: false,
    issues: [H.ref(164, 'Issue a')], origin: H.iso(H.NOW - H.HOUR), runId: 'run-a', runs: ['run-a'], error: null, run };
  return { roadmap: { state: 'running', stages: [{ id: 'st1', name: '', note: '', items: [x] }] }, issues: [] };
}
// the station that holds the pill: its label, the pill's title, the text of its hover card
function pillStation(html) {
  const stations = H.findAll(H.itemEl(html, 'a').outer, (e) => e.attrs['data-testid'] === 'roadmap-station');
  for (const st of stations) {
    const pill = H.findEl(st.inner, (e) => String(e.attrs.class || '').split(/\s+/).includes('rm-st-pill'));
    if (!pill) continue;
    const label = H.findEl(pill.inner, (e) => e.attrs['data-testid'] === 'status-label');
    const card = H.findEl(st.inner, (e) => e.attrs.role === 'tooltip');
    return { label: label ? H.visibleText(label.inner) : '', title: pill.attrs.title || '', card: card ? H.visibleText(card.inner) : '' };
  }
  return null;
}

for (const [lang, word] of [['en', 'Waiting for you'], ['pt-BR', 'Esperando você']]) {
  test(`roadmap (#213, ${lang}): a waiting station's pill reads "${word}" and its tooltip gives that full text, so a cut label can still be read`, async () => {
    const { R } = await ready(lang);
    const st = pillStation(R.html(waitingRoadmap(), () => {}, { showAll: true, since: 'total' }));
    assert.equal(st === null, false, 'the waiting station has a pill');
    assert.equal(st.label, word);
    const tip = `${st.card} ${st.title}`.toLocaleLowerCase(lang);
    assert.equal(tip.includes(word.toLocaleLowerCase(lang)), true, `the tooltip ("${st.card}"${st.title ? `, title "${st.title}"` : ''}) does not hold the pill's text "${word}"`);
  });
}

for (const [lang, word] of [['en', 'Round 2'], ['pt-BR', 'Rodada 2']]) {
  test(`roadmap (#213, ${lang}): a running station in its second round reads "${word}" on its pill and in its tooltip`, async () => {
    const { R } = await ready(lang);
    const st = pillStation(R.html(roundTwoRoadmap(), () => {}, { showAll: true, since: 'total' }));
    assert.equal(st === null, false, 'the running station has a pill');
    assert.equal(st.label, word);
    const tip = `${st.card} ${st.title}`.toLocaleLowerCase(lang);
    assert.equal(tip.includes(word.toLocaleLowerCase(lang)), true, `the tooltip ("${st.card}"${st.title ? `, title "${st.title}"` : ''}) does not hold the pill's text "${word}"`);
  });
}

test('roadmap (#213, en): a tooltip whose state word already reads as the pill does not repeat it', async () => {
  const { R } = await ready('en');
  const st = pillStation(R.html(waitingRoadmap(), () => {}, { showAll: true, since: 'total' }));
  assert.equal(st === null, false, 'the waiting station has a pill');
  assert.equal(st.card.toLowerCase().split('waiting for you').length - 1, 1, `"waiting for you" once in "${st.card}"`);
});
