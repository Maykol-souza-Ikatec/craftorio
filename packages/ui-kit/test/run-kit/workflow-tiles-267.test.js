// #267: the workflow tiles (packages/ui-kit/workflow-tiles.js, window.WorkflowTiles) the new-project wizard and the
// project's Settings › Workflows rows draw alike. Seam: window.WorkflowTiles.tiles / tile, their markup parsed into
// the mini DOM (test/mini-dom.js) and read as a user (or a click handler) sees it: title, line, tooltip, pressed,
// the caller's data attributes, the row's group label.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createDom, textOf } = require('../mini-dom');
const { withIcons } = require('../kit-icons');

function load() {
  const sandbox = { console };
  const dom = createDom({ window: sandbox });
  sandbox.window = sandbox;
  sandbox.document = dom.document;
  vm.createContext(withIcons(sandbox));
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'workflow-tiles.js'), 'utf8'), sandbox, { filename: 'workflow-tiles.js' });
  const render = (html) => { const host = dom.document.createElement('div'); host.innerHTML = html; return host; };
  return { WorkflowTiles: sandbox.WorkflowTiles, render };
}

const CHOICES = [
  { value: 'local-e2e', label: 'Local · tests the screens first' },
  { value: 'remote-code', label: 'Remote · <code> first & PR' },
];

test('#267 a row of tiles is a group named by its label, one tile per choice, only the current one pressed', () => {
  const { WorkflowTiles, render } = load();
  const host = render(WorkflowTiles.tiles({ kind: 'feature', choices: CHOICES, value: 'remote-code', label: 'Feature', act: 'data-ps-act="pick"', testid: 'settings-workflow-tile' }));
  const group = host.querySelector('[role="group"]');
  const tiles = [...host.querySelectorAll('[data-testid="settings-workflow-tile"]')];
  assert.deepEqual(
    [group?.getAttribute('aria-label'), tiles.map((b) => [b.getAttribute('data-value'), b.getAttribute('aria-pressed')])],
    ['Feature', [['local-e2e', 'false'], ['remote-code', 'true']]],
  );
});

test('#267 a tile shows the label\'s first part as its title, the rest as its line, the whole label as its tooltip', () => {
  const { WorkflowTiles, render } = load();
  const b = render(WorkflowTiles.tile({ kind: 'feature', value: 'local-e2e', label: 'Local · tests the screens first · then the code' })).querySelector('button');
  assert.deepEqual(
    [textOf(b.querySelector('.wizard-tile-title')).trim(), textOf(b.querySelector('.wizard-tile-text')).trim(), b.getAttribute('title')],
    ['Local', 'tests the screens first · then the code', 'Local · tests the screens first · then the code'],
  );
});

test('#267 a label without a line gives a tile with a title only', () => {
  const { WorkflowTiles, render } = load();
  const b = render(WorkflowTiles.tile({ kind: 'release', value: 'train', label: 'Release train' })).querySelector('button');
  assert.deepEqual([textOf(b.querySelector('.wizard-tile-title')).trim(), b.querySelector('.wizard-tile-text') === null], ['Release train', true]);
});

test('#267 a tile carries the caller\'s act attribute, its kind and value, and is disabled when asked', () => {
  const { WorkflowTiles, render } = load();
  const b = render(WorkflowTiles.tile({ kind: 'ci', value: 'pr+release', label: 'CI', act: 'data-act="workflow-pick"', disabled: true })).querySelector('button');
  assert.deepEqual(
    [b.getAttribute('data-act'), b.getAttribute('data-kind'), b.getAttribute('data-value'), b.hasAttribute('disabled'), b.getAttribute('aria-pressed')],
    ['workflow-pick', 'ci', 'pr+release', true, 'false'],
  );
});

test('#267 a label with markup is shown as text, never as markup', () => {
  const { WorkflowTiles, render } = load();
  const b = render(WorkflowTiles.tile({ kind: 'feature', value: 'remote-code', label: CHOICES[1].label })).querySelector('button');
  assert.deepEqual([b.querySelector('code') === null, textOf(b.querySelector('.wizard-tile-text')).trim()], [true, '<code> first & PR']);
});

test('#267 a tile\'s icon: a feature or fix variant shows what it tests first, release and CI their value\'s own', () => {
  const { WorkflowTiles } = load();
  const { ICONS, iconOf } = WorkflowTiles;
  assert.deepEqual(
    [iconOf('feature', 'local-e2e') === ICONS.tests.e2e, iconOf('fix', 'remote-code') === ICONS.tests.code, iconOf('release', 'train') === ICONS.release.train, iconOf('ci', 'none') === ICONS.ci.none, iconOf('release', 'unknown')],
    [true, true, true, true, ''],
  );
});
