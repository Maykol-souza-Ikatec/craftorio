// #384 the next step bar keeps the document's next step (DocsPrimary.primaryAction, fronts/plan/views/docs/docs-primary.js):
// the intent's and the spec's accept named by where it goes ("Go to the Spec" / "Go to the Plan", its title saying it
// accepts / signs the document first; a plan keeps "Accept plan"), never a decision action (those live in the decision
// card, docs-decisions.js). It waits, off with ONE reason, in this order: the writer's changes left to review (#362),
// then the open decisions ("N decisions have no answer yet", "Record the decisions first" once one is answered,
// "Recording…" while the writer records), then the open review notes ("N open notes"). "Apply N notes" is a ghost
// beside it (data-docs-primary="apply_notes", testid docs-apply-notes), never the filled step. The approval gate
// cannot record decisions: only the notes hold its accept. The real docs-primary.js, docs-decisions.js and
// docs-review.js (with docs-sections.js) in a vm with the real i18n; DocsList / DocsPanels reduced to what primaryAction reads.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIR = path.join(__dirname, '..', '..', 'views', 'docs');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function load(lang = 'en') {
  const i18n = require('@craftorio/shared/i18n');
  i18n.setLanguage(lang);
  const DocModel = require('@craftorio/shared/doc-model');
  const sandbox = {
    esc,
    t: (...a) => i18n.t(...a),
    I18n: i18n,
    DocModel,
    console,
    DocsList: { isAcceptedStatus: (doc, status) => !!DocModel.isAcceptedStatus(doc, status), runOf: () => null, issueOf: () => null, isDone: () => false },
    DocsPanels: {
      GATE: { intent: { accept: () => i18n.t('docs.accept_intent') }, spec: { accept: () => i18n.t('docs.sign_off_spec') }, plan: { accept: () => i18n.t('docs.accept_plan') } },
      openLabel: (doc) => doc,
    },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const f of ['docs-sections.js', 'docs-review.js', 'docs-decisions.js', 'docs-primary.js']) vm.runInContext(fs.readFileSync(path.join(DIR, f), 'utf8'), sandbox, { filename: f });
  return sandbox;
}
test.afterEach(() => require('@craftorio/shared/i18n').setLanguage('en'));

const WITH_DECISION = '# Spec\n\n## Design\n\nText.\n\n## Open questions\n\n**D1. Offline list?** Should it work offline? **Recommended:** yes.\n- Alternative: no.\n';
const NO_DECISION = '# Spec\n\n## Design\n\nText.\n';
const EDIT_GATE = { step_id: 'edit', edit: { agent: 'writer' }, choices: [{ id: 'review_again' }, { id: 'accept' }, { id: 'stop' }] };
const APPROVAL_GATE = { step_id: 'approval', choices: ['accept', 'revise'] };
const NOTES = [{ anchor: 'design', text: 'Say how.' }, { text: 'A general note.' }];

// the open document: a spec at the writer's edit gate by default
const doc = ({ doc: name = 'spec', md = WITH_DECISION, gate = EDIT_GATE, notes = [], answers = {}, ...rest } = {}) => ({
  doc: name, item: 'write-doc', gate, runId: gate ? 'r1' : null, notes, answers,
  data: { status: 'draft', source: { file: `docs/work/write-doc/${name}.md`, markdown: md }, translation: null }, ...rest,
});
const ITEMS = [{ item: 'write-doc', docs: [{ doc: 'intent', status: 'accepted' }, { doc: 'spec', status: 'draft' }] }];
// the step's label, state and reason, and its ghosts ("Apply N notes", "Review again")
function bar(S, o, review = {}) {
  const p = S.DocsPrimary.primaryAction(o, ITEMS, review);
  const ghosts = [].concat(p.secondary || []).filter(Boolean).map((s) => `${s.label}${s.disabled ? ' (off)' : ''}`);
  return { action: p.action, label: p.label, disabled: !!p.disabled, why: p.disabled ? p.why : '', help: p.help || '', ghosts };
}

test('#384 nothing holds it: the spec\'s sign-off reads "Go to the Plan", on, its title saying it signs the spec first', () => {
  const S = load();
  assert.deepEqual(bar(S, doc({ md: NO_DECISION })), { action: 'accept', label: 'Go to the Plan', disabled: false, why: '', help: 'Signs off the spec and goes on to the plan', ghosts: [] });
  assert.deepEqual([bar(S, doc({ doc: 'intent', md: NO_DECISION })).label, bar(S, doc({ doc: 'intent', md: NO_DECISION })).help], ['Go to the Spec', 'Accepts the intent and goes on to the spec']);
  assert.deepEqual([bar(S, doc({ doc: 'plan', md: NO_DECISION })).label, bar(S, doc({ doc: 'plan', md: NO_DECISION })).help], ['Accept plan', '']);
});

test('#384 the reasons in order: the changes left, then the decisions, then the notes', () => {
  const S = load();
  const all = doc({ notes: NOTES });
  // changes left, none shown: the sign-off waits for them (the decisions and notes keep their turn)
  assert.deepEqual(bar(S, all, { left: 2, next: null }), { action: 'accept', label: 'Go to the Plan', disabled: true, why: 'Review the 2 changes first', help: 'Signs off the spec and goes on to the plan', ghosts: ['Apply 2 notes'] });
  // no change left: the open decision
  assert.equal(bar(S, all).why, '1 decision has no answer yet');
  // the decision answered, not recorded yet
  assert.equal(bar(S, doc({ notes: NOTES, answers: { D1: { option: 0 } } })).why, 'Record the decisions first');
  // the writer recording it
  assert.equal(bar(S, doc({ notes: NOTES, answers: { D1: { option: 0 } }, recordingDecisions: true })).why, S.DocsDecisions.recordingText());
  // no decision: the open notes
  assert.deepEqual(bar(S, doc({ md: NO_DECISION, notes: NOTES })), { action: 'accept', label: 'Go to the Plan', disabled: true, why: '2 open notes', help: 'Signs off the spec and goes on to the plan', ghosts: ['Apply 2 notes'] });
});

test('#384 the bar never offers a decision action, with decisions open or every one answered', () => {
  const S = load();
  for (const o of [doc(), doc({ answers: { D1: { option: 0 } } }), doc({ gate: null }), doc({ gate: null, answers: { D1: { option: 1 } } })]) {
    const p = bar(S, o);
    assert.equal(['record_decisions', 'accept_recommendation'].includes(p.action), false, JSON.stringify(p));
    assert.equal(/Record|recommendation/.test(`${p.label} ${p.ghosts.join(' ')}`), false, JSON.stringify(p));
  }
  // no run: the document's own accept, off for the open decision
  assert.deepEqual(bar(S, doc({ gate: null })), { action: 'accept_without_run', label: 'Go to the Plan', disabled: true, why: '1 decision has no answer yet', help: 'Signs off the spec and goes on to the plan', ghosts: [] });
});

test('#384 "Apply N notes" is a ghost with its own action, never the filled step; off while the writer does not wait', () => {
  const S = load();
  const p = S.DocsPrimary.primaryAction(doc({ md: NO_DECISION, notes: NOTES }), ITEMS, {});
  const ghost = [].concat(p.secondary)[0];
  assert.deepEqual([ghost.action, ghost.testid, ghost.label, ghost.disabled], ['apply_notes', 'docs-apply-notes', 'Apply 2 notes', false]);
  assert.notEqual(p.action, 'apply_notes');
  const idle = [].concat(S.DocsPrimary.primaryAction(doc({ md: NO_DECISION, notes: NOTES, runId: null }), ITEMS, {}).secondary)[0];
  assert.deepEqual([idle.disabled, idle.why], [true, 'The writer is not waiting for a request yet.']);
});

test('#384 the approval gate: only the open notes hold its accept (it cannot record decisions)', () => {
  const S = load();
  assert.deepEqual(bar(S, doc({ gate: APPROVAL_GATE })), { action: 'accept', label: 'Go to the Plan', disabled: false, why: '', help: 'Signs off the spec and goes on to the plan', ghosts: [] });
  assert.deepEqual(bar(S, doc({ gate: APPROVAL_GATE, notes: NOTES })).why, '2 open notes');
});

test('#384 in pt-BR: "Ir para o Plano", "1 decisão ainda sem resposta", "Grave as decisões primeiro", "Aplicar 2 notas"', () => {
  const S = load('pt-BR');
  assert.deepEqual([bar(S, doc()).label, bar(S, doc()).why], ['Ir para o Plano', '1 decisão ainda sem resposta']);
  assert.equal(bar(S, doc({ answers: { D1: { option: 0 } } })).why, 'Grave as decisões primeiro');
  assert.deepEqual(bar(S, doc({ md: NO_DECISION, notes: NOTES })).ghosts, ['Aplicar 2 notas']);
  assert.equal(bar(S, doc({ doc: 'intent', md: NO_DECISION })).label, 'Ir para a Spec');
});
