// #481 (#290, #224 after #438): the gate card's collapsed Details (packages/ui-kit/gate-panel.js gateFooterHtml)
// leads with the gate's report and release notes (the release summary of the Ship gate first, #290), then the
// facts one per item, then the whole message folded once more ("Full message").
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox.js');

const root = path.join(__dirname, '..', '..', '..', '..');
const src = ['dom.js', 'page-state.js', 'view-registry.js', 'app.js'].map((f) => fs.readFileSync(path.join(root, 'packages', 'ui-kit', f), 'utf8')).join('\n');
const gateSrc = fs.readFileSync(path.join(root, 'packages', 'ui-kit', 'gate-panel.js'), 'utf8');

function loadFooter() {
  const esc = /const esc = \(s\) => [^\n]+/.exec(src)[0];
  const fn = (name) => {
    const m = new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`).exec(gateSrc);
    assert.ok(m, `${name} not found in gate-panel.js: the source moved`);
    return m[0];
  };
  const facts = /const gateFacts = [^\n]+/.exec(gateSrc)[0];
  const keyOf = /const gateKeyOf = [^\n]+/.exec(gateSrc)[0];
  const sandbox = { window: {}, gateAnswers: () => [] };
  vm.createContext(withI18n(sandbox));
  sandbox.I18n = sandbox.I18n || { translated: (_k, d) => d };
  vm.runInContext(`${esc}\n${facts}\n${keyOf}\n${fn('gateShapeRecommend')}\n${fn('gateShapeOf')}\n${fn('gateFooterHtml')}\nthis.gateFooterHtml = gateFooterHtml;`, sandbox);
  return sandbox.gateFooterHtml;
}

const ship = { step_id: 'ship', shape: { what: 'v1.0: the unit suite is green after 1 fix round(s).', details: ['Unit: 12 passed', 'Not on origin yet:', 'abc12345 Fix the red suite'], options: [] } };
const summary = '<div class="md" data-testid="release-summary"><p>Ready to ship.</p><h2>Timeline</h2></div>';

test('#481 the Ship gate\'s Details lead with the release summary, before its facts ("Not on origin yet")', () => {
  const html = String(loadFooter()(ship, summary, { fullHtml: '<pre>whole message</pre>' }));
  const at = (needle) => html.indexOf(needle);
  assert.ok(at('data-testid="gate-details"') >= 0, 'the Details are drawn');
  assert.ok(at('data-testid="release-summary"') > at('data-testid="gate-details"'), 'the release summary is inside the Details');
  assert.ok(at('data-testid="release-summary"') < at('Not on origin yet'), 'the release summary comes before the facts');
  assert.ok(at('Not on origin yet') < at('gate-full-message'), 'the facts come before the whole message');
});

test('#481 a gate with no report keeps its facts first in the Details', () => {
  const html = String(loadFooter()(ship));
  assert.match(html, /<summary class="small">[^<]*<\/summary><ul class="gate-details-list small">/, 'the facts follow the Details\' summary');
});
