// #247 (step 9 of phase 2 of #172): a test helper (not a test) holding the contract between a screen and
// its channels, which is packages/contract's entries (owner's decision, 2026-12-02).
// - checkScreenChannels(screen, { root }): one problem per `window.api` method a screen module's files
//   call (scripts/source-scan.js apiCalls, the scan fronts/modules.json's `channels` come from) that
//   packages/contract/contract.json has no entry for, naming the screen, the file and the method.
// - checkFakeAnswers(screen, answers, { root }): one problem per fake answer ({ test, method, value }, as
//   the page harness records them: renderer-app-harness.js answersTo / recordedAnswers) outside its
//   channel's schema.result, naming the test, the field and the channel; a channel without a result
//   schema, or a method of no channel, accepts anything.
// - screenContractTests(screen): the tests of a screen's <tests>/contract.test.js: its channels exist;
//   the harness checks its page tests' fake answers (fakeAnswersHook, at the end of each page test file).
// Each screen's contract.test.js runs when its own files change, and when the schema hash of a channel it
// calls changes (scripts/contract.js changedChannelScreens). docs/agents/testing/channel-tests.md.
const fs = require('fs');
const path = require('path');
const { validateSchema } = require('@craftorio/shared/json-schema');
const { apiCalls } = require('../../../../scripts/source-scan');
const { frontModules, frontModulesOf, frontSourceFiles } = require('../../../../scripts/source-tree');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const CONTRACT = 'packages/contract/contract.json';
const SCRIPT = /\.jsx?$/;

const contractEntries = (root) => JSON.parse(fs.readFileSync(path.join(root, CONTRACT), 'utf8')).entries || [];

function screenModule(screen, root) {
  const map = frontModules(root);
  const mod = map?.modules?.[screen];
  if (!mod) throw new Error(`unknown screen ${screen}: ${root === ROOT ? '' : `${root}/`}fronts/modules.json has no such module`);
  return { map, mod };
}

// The script files of a screen module, paths from root: the front's source files, and the module's own
// literal (non-glob) paths in a repository whose workspaces do not list them
function screenFiles(screen, root) {
  const { map, mod } = screenModule(screen, root);
  const literal = (mod.files || []).filter((f) => !/[*!?[{]/.test(f) && fs.existsSync(path.join(root, f)));
  const files = [...new Set([...frontSourceFiles(root), ...literal])];
  return files.filter((f) => SCRIPT.test(f) && frontModulesOf(map, f).includes(screen)).sort();
}

// A file that declares its own `api` (e.g. a UMD module's `const api = factory()`): only its
// `window.api.x(` calls are the page API's
const OWN_API = /\b(?:const|let|var)\s+api\s*=/;
const windowApiCalls = (text) => new Set([...text.matchAll(/\bwindow\.api\.([A-Za-z0-9_]+)\s*\(/g)].map((m) => m[1]));

function checkScreenChannels(screen, { root = ROOT } = {}) {
  const methods = new Set(contractEntries(root).map((e) => e.method).filter(Boolean));
  const problems = [];
  for (const file of screenFiles(screen, root)) {
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    for (const method of [...(OWN_API.test(text) ? windowApiCalls(text) : apiCalls(text))].sort()) {
      if (!methods.has(method)) problems.push(`${screen}: ${file} calls window.api.${method}, which ${CONTRACT} does not have: add the channel to the engine (then npm run contract) or call one it has`);
    }
  }
  return problems;
}

function checkFakeAnswers(screen, answers, { root = ROOT } = {}) {
  const byMethod = new Map(contractEntries(root).filter((e) => e.channel && e.method).map((e) => [e.method, e]));
  const problems = [];
  for (const { test, method, value } of answers || []) {
    const entry = byMethod.get(method);
    if (!entry?.schema || !('result' in entry.schema)) continue;
    const errs = validateSchema(value === undefined ? null : value, entry.schema.result, 'result');
    if (errs.length) problems.push(`${screen}: test "${test}" fakes ${method} (${entry.channel}) outside its schema.result: ${errs.join('; ')}`);
  }
  return problems;
}

// The screen module whose test folder holds `file` (absolute), or null
function screenOfTest(file, root = ROOT) {
  const map = frontModules(root);
  if (!map) return null;
  const rel = path.relative(root, file).split(path.sep).join('/');
  const hit = Object.entries(map.modules)
    .filter(([, m]) => m.layer === map.screen_layer && m.tests && rel.startsWith(`${m.tests}/`))
    .sort((a, b) => b[1].tests.length - a[1].tests.length)[0];
  return hit ? hit[0] : null;
}

// The tests of a screen's contract.test.js
function screenContractTests(screen) {
  const test = require('node:test');
  const assert = require('node:assert/strict');
  test(`#247 ${screen} calls only channels of the contract`, () => {
    assert.deepEqual(checkScreenChannels(screen), []);
  });
  test(`#247 ${screen}'s page tests fake answers within their channels' result schemas`, () => {
    const { mod } = screenModule(screen, ROOT);
    assert.ok(fs.existsSync(path.join(ROOT, mod.tests)), `${mod.tests}: the screen's test folder`);
    // the harness checks them at the end of each page test file (fakeAnswersHook); here, that it is wired
    // and that the screen's known drifts (the ratchet) name page tests that still exist
    const harness = require('../renderer-app-harness');
    assert.equal(typeof harness.recordedAnswers, 'function', 'the harness records the fake answers');
    assert.deepEqual(checkFakeAnswers(screen, harness.recordedAnswers()), []);
    const { known } = require('./fake-answers-known.json');
    const gone = Object.keys(known).filter((f) => f.startsWith(`${mod.tests}/`) && !fs.existsSync(path.join(ROOT, f)));
    assert.deepEqual(gone, [], 'remove these files from packages/ui-kit/test/helpers/fake-answers-known.json');
  });
}

module.exports = {
  checkFakeAnswers,
  checkScreenChannels,
  screenContractTests,
  screenOfTest,
};
