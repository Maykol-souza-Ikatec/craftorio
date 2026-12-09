// #167 the Security gates' messages as approval.requested carries them (engine/run/gates.js: the gate's message, or
// in pt-BR the catalog's text with the rendered message_params): major_gate names the version on the branch and,
// on a retake for another major, why it asks again (the `retake` and `version` params); still_reported lists each
// `still` and `new` entry on its own line, with its next paragraphs starting a line.
require('../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const I18n = require('@craftorio/shared/i18n');
const { methods: gates } = require('../../engine/run/gates');
const { loadWorkflow } = require('../../engine/workflow');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const securityStep = (id) => loadWorkflow(path.join(ROOT, 'workflows', 'security.yaml')).steps.find((s) => s.id === id);

test.afterEach(() => I18n.setLanguage('en'));

// the message approval.requested carries for this gate, opened on a run whose context is ctx
function shown(step, ctx = {}) {
  const events = [];
  const run = {
    ...gates, pausing: false, nApproval: 0, inputs: {}, approvals: new Map(), orchestrator: {}, issues: [], localPreview: null,
    ctx: { inputs: {}, vars: {}, steps: {}, bare: true, ...ctx },
    emitEvent: (type, payload) => events.push({ type, payload }), syncGateClock() {}, setStatus() {}, resolveApproval() {},
  };
  run.requestApproval(step).catch(() => {});
  return String(events.find((e) => e.type === 'approval.requested').payload.message);
}

const INPUTS = { package: 'express', fixed_version: '5.0.1', kind: 'dependency', major: true, tool: 'osv-scanner', file: '', rule: '' };
const majorCtx = (version, vars = {}) => ({
  inputs: INPUTS, vars,
  steps: {
    try_major: { visits: 2, output: { branch: 'security/express-5', changelog: 'app.del removed', version } },
    major_tests: { output: { status: 'pass', failed: 0, message: '12 passed' } },
  },
});

for (const lang of ['en', 'pt-BR']) {
  test(`#167 major_gate in ${lang}: a retake for another major names the version on the branch, the requested one and the major taken`, () => {
    I18n.setLanguage(lang);
    const msg = shown(securityStep('major_gate'), majorCtx('6.0.0', { major_taken: '5' }));
    assert.match(msg, /6\.0\.0/, msg);
    assert.match(msg, /5\.0\.1/, msg);
    assert.match(msg, lang === 'en' ? /You took major 5\b.*major 6\b/ : /Você aceitou o major 5\b.*major 6\b/, msg);
    assert.doesNotMatch(msg, /\{\w+\}/, 'no placeholder left unfilled');
  });

  test(`#167 major_gate in ${lang}: the first ask names the version on the branch and says nothing about a retake`, () => {
    I18n.setLanguage(lang);
    const msg = shown(securityStep('major_gate'), majorCtx('5.0.2'));
    assert.match(msg, /5\.0\.2/, msg);
    assert.match(msg, /5\.0\.1/, msg);
    assert.doesNotMatch(msg, /You took major|Você aceitou o major/, msg);
    assert.doesNotMatch(msg, /\{\w+\}/);
  });
}

const entry = (tool, pkg, version, id) => ({ kind: 'dependency', tool, package: pkg, version, ids: [id], rule: '', file: '', line: null });
const STILL_CTX = {
  inputs: INPUTS, vars: { security_returns: '2' },
  steps: {
    final_check: {
      output: {
        status: 'fail',
        message: 'The finding is still reported, and the change brought 2 new vulnerabilities.',
        still: [entry('osv-scanner', 'express', '5.0.1', 'GHSA-old1-aaaa-bbbb')],
        new: [entry('osv-scanner', 'path-to-regexp', '8.0.0', 'GHSA-new1-cccc-dddd'), entry('npm-audit', 'body-parser', '2.0.0', 'GHSA-new2-eeee-ffff')],
        failed: [],
      },
    },
  },
};
const lineOf = (msg, re) => msg.split('\n').filter((l) => re.test(l));

for (const [lang, labels] of Object.entries({ en: ['New since the base', 'Try again'], 'pt-BR': ['Novo desde a base', 'Tentar de novo'] })) {
  test(`#167 still_reported in ${lang}: each still and new entry is on its own line, the next paragraphs start a line`, () => {
    I18n.setLanguage(lang);
    const msg = shown(securityStep('still_reported'), STILL_CTX);
    for (const pkg of ['express', 'path-to-regexp', 'body-parser']) {
      const lines = lineOf(msg, new RegExp(`^- \\S+: ${pkg} `));
      assert.equal(lines.length, 1, `one line for ${pkg}:\n${msg}`);
    }
    // an entry's line holds that entry only
    assert.equal(lineOf(msg, /path-to-regexp.*body-parser|body-parser.*path-to-regexp|express 5\.0\.1.*path-to-regexp/).length, 0, msg);
    for (const label of labels) assert.match(msg, new RegExp(`^${label}`, 'm'), `"${label}" starts a line:\n${msg}`);
    assert.doesNotMatch(msg, /\{\w+\}/);
  });
}
