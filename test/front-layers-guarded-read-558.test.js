// #558: a page global read through a `typeof` guard (`typeof state !== 'undefined' ? state : {}`) is a
// read for the front's layers rule (scripts/source-scan.js globalReads, through scripts/dep-map.js
// globalUseEdges), and the front's metrics (scripts/front-module-metrics.js graphMetrics) count the
// same uses as the rule: a parameter, an object key, a string or a comment with a global's name is no use.
// The shared models (layer 0) get the page's state from the getter packages/ui-kit/page-state.js registers.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const { globalReads } = require('../scripts/source-scan');
const { globalUseEdges } = require('../scripts/dep-map');
const { graphMetrics } = require('../scripts/front-module-metrics');
const { checkLayers, FRONT_FROZEN } = require('../scripts/layers');

function tree(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'front-layers-558-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, typeof content === 'string' ? content : `${JSON.stringify(content, null, 2)}\n`);
  }
  return root;
}

// a page with one front (fronts/main): a model (layer 0) and the kit (layer 2), loaded in this order
function page(t, files) {
  const scripts = Object.keys(files).map((f) => `../../../${f}`);
  return tree(t, {
    'package.json': { name: 'fixture', private: true, workspaces: ['fronts/*'] },
    'fronts/main/package.json': { name: '@fixture/main', version: '0.0.0' },
    'fronts/modules.json': {
      modules: {
        models: { layer: 0, files: ['fronts/main/models/**'] },
        kit: { layer: 2, files: ['fronts/main/kit/**'] },
      },
    },
    'apps/desktop/renderer/index.html': `<html><body>\n${scripts.map((s) => `<script src="${s}"></script>`).join('\n')}\n</body></html>\n`,
    ...files,
  });
}

const GUARDED = "function current() {\n  const g = typeof state !== 'undefined' ? state : {};\n  return g.settings;\n}\n";
const STATE = 'const state = { settings: {} };\n';

test('#558: globalReads reports a global read through a typeof guard, at its line', () => {
  assert.equal(globalReads(GUARDED).get('state'), 2, [...globalReads(GUARDED).keys()].join(', '));
});

test('#558: a model reading the kit\'s state through a typeof guard is an edge of the layers rule', (t) => {
  const root = page(t, {
    'fronts/main/kit/page-state.js': STATE,
    'fronts/main/models/zone.js': GUARDED,
  });
  const edges = globalUseEdges(root).edges.map((e) => `${e.from}->${e.to} ${e.name}:${e.line}`);
  assert.deepEqual(edges, ['fronts/main/models/zone.js->fronts/main/kit/page-state.js state:2']);
});

test('#558: the metrics count no use for a parameter, an object key, a string or a comment with a global\'s name', (t) => {
  const root = page(t, {
    'fronts/main/kit/page-state.js': STATE,
    'fronts/main/models/zone.js': [
      '// state.settings is read by the caller',
      'function one(state) { return state.settings; }',
      'const o = { state: 1 };',
      'function two() { return o.state + "state.x"; }',
      '',
    ].join('\n'),
  });
  assert.deepEqual(globalUseEdges(root).edges, []);
  const m = graphMetrics(root);
  assert.equal(m.uses, 0);
  assert.equal(m.against, 0);
});

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const SHARED = ['packages/shared/default-workflow.js', 'packages/shared/time-zone.js'];

test('#558: the shared models read no page global (the layers rule finds no read of theirs)', () => {
  for (const file of SHARED) {
    assert.equal(globalReads(read(file)).has('state'), false, file);
  }
  const edges = globalUseEdges(ROOT).edges.filter((e) => SHARED.includes(e.from));
  assert.deepEqual(edges, []);
});

// the page as index.html loads it: the shared models, then page-state.js (which registers the state)
function pageSandbox({ register = true } = {}) {
  const window = { CurrentProject: { get: () => 'p' } };
  const sandbox = { window, console };
  vm.createContext(sandbox);
  for (const file of SHARED) vm.runInContext(read(file), sandbox, { filename: file });
  Object.assign(sandbox, { DefaultWorkflow: window.DefaultWorkflow, TimeZone: window.TimeZone });
  if (register) vm.runInContext(read('packages/ui-kit/page-state.js'), sandbox, { filename: 'page-state.js' });
  else vm.runInContext('const state = { settings: {}, workflows: [], projects: [] };', sandbox);
  vm.runInContext([
    "state.settings = { timeZone: 'Asia/Tokyo' };",
    "state.workflows = [{ file: 'feature.yaml', name: 'feature' }, { file: 'mine.yaml', name: 'Mine' }];",
    "state.projects = [{ id: 'p', defaultWorkflow: 'mine.yaml', workflows: [{ name: 'mine', category: 'build' }] }];",
  ].join('\n'), sandbox);
  return window;
}

test('#558: on the page the time zone and the default workflow come from the state page-state.js registers', () => {
  const w = pageSandbox();
  assert.equal(w.TimeZone.current(), 'Asia/Tokyo');
  assert.equal(w.DefaultWorkflow.current().file, 'mine.yaml');
  // Array.from: the vm's array into this realm's, for deepEqual
  assert.deepEqual(Array.from(w.DefaultWorkflow.projectFirst([{ file: 'feature.yaml' }, { file: 'mine.yaml' }]), (x) => x.file), ['mine.yaml', 'feature.yaml']);
});

test('#558: a page `state` nobody registered is not read: the models answer as in Node', () => {
  const w = pageSandbox({ register: false });
  assert.equal(w.TimeZone.current(), w.TimeZone.systemZone());
  assert.equal(w.DefaultWorkflow.current().file, 'feature.yaml');
});

test('#558: in Node the time zone is the computer\'s and the default workflow feature', () => {
  const TimeZone = require('@craftorio/shared/time-zone');
  const DefaultWorkflow = require('@craftorio/shared/default-workflow');
  assert.equal(TimeZone.current(), TimeZone.systemZone());
  assert.equal(DefaultWorkflow.current().file, 'feature.yaml');
});

test('#558: on the repository the metrics find the uses against the layers and the cycles the rule finds', { timeout: 120000 }, () => {
  const front = checkLayers().filter((p) => p.kind === 'front-layer');
  const m = graphMetrics();
  if (front.length === 0 && FRONT_FROZEN.length === 0) {
    assert.equal(m.against, 0, `the rule finds no use against the layers, the metrics ${m.against}`);
    assert.deepEqual(m.cycles, []);
  } else {
    assert.ok(m.against > 0, front.map((p) => p.message).join('\n'));
  }
});
