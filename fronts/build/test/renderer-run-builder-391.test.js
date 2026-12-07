// #391 (#407, #408): the Run screen's one tablist and its events' families and summaries, the Builder's
// "what is missing" before Run, and the catalogs' new keys. Functions are read from the view sources and
// run in a vm with stubs (the same approach as packages/ui-kit/test/artifacts-toggle.test.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..', '..', '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const runSrc = read('fronts/build/views/run/run.js');
const eventsSrc = read('fronts/build/views/run/run-events.js');
const builderSrc = read('fronts/build/views/workflows/builder.js');
const workflowsSrc = read('fronts/build/views/workflows/workflows.js');
const en = JSON.parse(read('packages/shared/i18n/en.json'));
const pt = JSON.parse(read('packages/shared/i18n/pt-BR.json'));

function extract(name, re, src) {
  const m = re.exec(src);
  assert.ok(m, `${name} not found: the source moved`);
  return m[0];
}
// a t() that interpolates the en catalog, so the tests read the words the user reads
const tEn = (key, vars = {}) => String(en[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));

test('#407 the Run screen has one tablist, every tab names its panel, the panels are tabpanels', () => {
  const markup = runSrc.slice(runSrc.indexOf("id: 'run',"));
  assert.equal((markup.match(/role="tablist"/g) || []).length, 1);
  const tabs = markup.match(/<button[^>]*role="tab"[^>]*>/g) || [];
  assert.equal(tabs.length, 5, 'Artifacts, Session, Events, Chat, 3D');
  for (const tab of tabs) assert.match(tab, /aria-controls="[\w-]+"/, tab);
  for (const id of ['tab-artifacts', 'tab-detail', 'tab-events']) {
    assert.match(markup, new RegExp(`id="${id}"[^>]*role="tabpanel"`), id);
  }
});

test('#407 events are grouped by family and summarised in one line', () => {
  const ctx = {};
  vm.runInNewContext([
    extract('eventFamily', /const eventFamily = \(type\) => \{[\s\S]*?\n\};/, eventsSrc),
    extract('EVENT_SUMMARY_KEYS', /const EVENT_SUMMARY_KEYS = [^\n]+/, eventsSrc),
    extract('eventSummary', /function eventSummary\(rest\) \{[\s\S]*?\n\}/, eventsSrc),
    extract('eventView', /function eventView\(ev\) \{[\s\S]*?\n\}/, eventsSrc),
    'this.eventFamily = eventFamily; this.eventSummary = eventSummary; this.eventView = eventView;',
  ].join('\n'), ctx);
  // the search reads what the row shows: no seq, ts nor run_id, and the step from step_id or step
  const v = ctx.eventView({ seq: 3, ts: 't', type: 'gate.waiting', run_id: 'r-123', step: 'review' });
  assert.equal(v.step, 'review');
  assert.equal(v.summary, '{"step":"review"}');
  assert.equal(ctx.eventFamily('step.transition'), 'step');
  assert.equal(ctx.eventFamily('session.stream'), 'session');
  assert.equal(ctx.eventFamily('log'), 'log');
  assert.equal(ctx.eventFamily('gate.waiting'), 'other');
  assert.equal(ctx.eventFamily(undefined), 'other');
  assert.equal(ctx.eventSummary({ message: '  [mock] local\n merge  not executed ' }), '[mock] local merge not executed');
  assert.equal(ctx.eventSummary({ n: 1 }), '{"n":1}');
});

function builder(spec, mode = 'full') {
  const ctx = { t: tEn, b: { spec, mode }, editable: () => mode !== 'readonly' };
  vm.runInNewContext([
    extract('blank', /const blank = [^\n]+/, builderSrc),
    extract('missing', /function missing\(\) \{[\s\S]*?\n {2}\}/, builderSrc),
    'this.missing = missing;',
  ].join('\n'), ctx);
  return ctx.missing;
}

test('#408 Run says what is missing: the name, each agent desk without a task, each gate without a message', () => {
  const steps = [{ kind: 'agent', brief: '' }, { kind: 'gate', message: '' }, { kind: 'agent', brief: '  ' }];
  assert.deepEqual([...builder({ name: '', steps })()], ['name', 'step 1 task', 'step 2 message', 'step 3 task']);
  assert.equal(tEn('builder.run_missing', { items: 'name, step 1 task' }), 'Missing: name, step 1 task');
  assert.deepEqual([...builder({ name: 'mine', steps: [{ kind: 'agent', brief: 'Do it' }, { kind: 'gate', message: 'Check it' }] })()], []);
  // a fixed workflow keeps its steps (patchWorkflow asks only the name)
  assert.deepEqual([...builder({ name: 'mine', fixed: true, steps })()], []);
  assert.deepEqual([...builder({ name: '', fixed: true, steps })()], ['name']);
  // a bundled (read-only) workflow is only run, never edited: nothing is asked of it
  assert.deepEqual([...builder({ name: '', steps }, 'readonly')()], []);
});

test('#408 Save is the Builder\'s primary button; Run is not, its reason sits next to it', () => {
  assert.match(workflowsSrc, /id="wb-save" class="btn primary sm"/);
  assert.match(workflowsSrc, /id="wb-run" class="btn sm"/);
  assert.match(workflowsSrc, /id="wb-run-reason"[^>]*data-testid="wb-run-reason"/);
});

test('#408 the Builder has no hard-coded English labels left for the reported controls', () => {
  for (const s of ["'Plan & Design'", "'A person'", "'An AI agent'", "'Custom'", "'Random agent'", "'Read-only'", "'Can edit files and run commands'", "'Display name'"]) {
    assert.ok(!builderSrc.includes(s), s);
  }
});

test('#391 every new key is in both catalogs, translated in pt-BR', () => {
  const keys = [
    'artifacts.show_n_more', 'run.breadcrumb', 'run.events_showing', 'run.events_view_json', 'run.events_search',
    ...['all', 'step', 'session', 'log', 'other'].map((f) => `run.event_chip_${f}`),
    ...['step', 'session', 'log', 'other'].map((f) => `run.event_family_${f}`),
    ...['default', 'low', 'medium', 'high', 'xhigh'].map((e) => `builder.effort_${e}`),
    'builder.run_missing', 'builder.missing_name', 'builder.missing_step_task', 'builder.access_edit', 'builder.source_custom',
  ];
  for (const k of keys) {
    assert.ok(en[k], `en ${k}`);
    assert.ok(pt[k], `pt-BR ${k}`);
  }
  assert.equal(pt['builder.access_edit'], 'Pode editar arquivos e rodar comandos');
  assert.equal(pt['builder.effort_xhigh'], 'Muito alto');
  assert.equal(pt['run.events_view_json'], 'Ver JSON');
});
