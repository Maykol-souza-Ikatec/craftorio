// #235 acceptance: the repository guards (test/guards.json) run at rule_check, before the review.
// A deterministic guard (docs regenerated, typecheck CHECKED, file-size caps, i18n, contract fixtures,
// E2E inventory…) used to be caught only by the whole suite after the review; now the `type: check`
// step that names a guard list runs every guard of it in the run's checkout, and a failing guard fails
// the step like a rule finding (failure_kind 'rules', so the workflow sends it back to develop),
// naming the guard file and its message.
// Interface assumed (the developer implements it):
//   - a `type: check` step takes `guards: <path of the guard list, relative to the checkout>`; the
//     AI Development workflows' rule_check sets `guards: test/guards.json`;
//   - runCheckStep runs the step's command and, when the list exists, the guard test files it names
//     (a JSON array of repository-relative test files, as test/guards.json today);
//   - a guard failure: status 'fail', failure_kind 'rules', the guard's file in `message` and `cause`,
//     its assertion message in `message`.
// Seams: WorkflowRun.prototype.runCheckStep on a small run state (as check-step-dir-63.test.js), with
// real `node --test` guards in a temp checkout; loadWorkflow + evalExpr for the workflows' routes;
// the repository's test/guards.json for the list. The whole suite still runs every guard (nothing is
// removed from it): the list only names existing, non-slow test files.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WorkflowRun, loadWorkflow, evalExpr } = require('../engine/workflow');

const REPO = path.join(__dirname, '..', '..', '..');
const WORKFLOWS = ['ai-development-local-hero.yaml', 'ai-development-remote-hero.yaml']
  .map((f) => path.join(REPO, '.craftorio', 'workflows', f));

function tmp(t, name) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), `check-guards-${name}-`)));
  t.after(() => { try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 25, retryDelay: 200 }); } catch { /* left in tmp */ } });
  return dir;
}

function runState(t, worktree) {
  return Object.assign(Object.create(WorkflowRun.prototype), {
    mock: false, machine: { simulated: false }, runDir: tmp(t, 'run'), runId: 'run-235',
    worktree: { dir: worktree }, ctx: { worktree_dir: worktree, inputs: {}, steps: {} },
    abort: new AbortController(), wf: {}, emitEvent: () => {},
  });
}

const PASSING = "require('node:test')('docs are generated', () => {});\n";
const BROKEN = "require('node:test')('README is regenerated', () => { require('node:assert/strict').fail('README.md is out of date: run npm run docs'); });\n";

// a checkout with a guard list and its guard files
function checkout(t, guards) {
  const dir = tmp(t, 'checkout');
  fs.mkdirSync(path.join(dir, 'test'), { recursive: true });
  for (const [file, body] of Object.entries(guards)) fs.writeFileSync(path.join(dir, file), body);
  fs.writeFileSync(path.join(dir, 'test', 'guards.json'), JSON.stringify(Object.keys(guards), null, 2));
  return dir;
}

const ruleCheck = (state, step = {}) => state.runCheckStep({ id: 'rule_check', type: 'check', command: 'node -e "0"', guards: 'test/guards.json', ...step }, { visits: 1 });

test('#235 a broken guard fails rule_check as a rule finding, naming the guard and its message', { timeout: 120000 }, async (t) => {
  const dir = checkout(t, { 'test/docs-ok.test.js': PASSING, 'test/docs-readme.test.js': BROKEN });
  const out = await ruleCheck(runState(t, dir));
  assert.equal(out.status, 'fail', out.message);
  assert.equal(out.failure_kind, 'rules', 'a guard is the change\'s to fix: back to develop, not the environment gate');
  assert.match(out.message, /test\/docs-readme\.test\.js/, 'the message names the failing guard');
  assert.match(out.message, /README\.md is out of date: run npm run docs/, 'the message carries the guard\'s own message');
  assert.match(String(out.cause), /docs-readme\.test\.js/, 'the one-line cause names the guard');
  assert.doesNotMatch(out.message, /docs-ok\.test\.js.*(fail|✖)/, 'a passing guard is not reported as failing');
});

test('#235 rule_check passes when the command and every guard pass', { timeout: 120000 }, async (t) => {
  const dir = checkout(t, { 'test/docs-ok.test.js': PASSING, 'test/size-ok.test.js': PASSING });
  const out = await ruleCheck(runState(t, dir));
  assert.equal(out.status, 'pass', out.message);
});

test('#235 a broken guard fails rule_check even when the check command itself passes', { timeout: 120000 }, async (t) => {
  const dir = checkout(t, { 'test/docs-readme.test.js': BROKEN });
  const out = await ruleCheck(runState(t, dir), { command: 'node -e "process.exit(0)"' });
  assert.equal(out.status, 'fail', out.message);
  assert.match(out.message, /docs-readme\.test\.js/);
});

for (const file of WORKFLOWS) {
  const name = path.basename(file);

  test(`#235 ${name}: rule_check runs the guards of test/guards.json`, () => {
    const wf = loadWorkflow(file);
    const step = wf.steps.find((s) => s.id === 'rule_check');
    assert.ok(step, 'no rule_check step');
    assert.equal(step.type, 'check');
    assert.equal(String(step.guards || '').trim(), 'test/guards.json', 'rule_check names the guard list');
  });

  test(`#235 ${name}: a guard failure at rule_check goes back to develop, before code_review`, () => {
    const wf = loadWorkflow(file);
    const step = wf.steps.find((s) => s.id === 'rule_check');
    assert.equal(String(step.guards || '').trim(), 'test/guards.json', 'rule_check names the guard list');
    // what runCheckStep returns for a broken guard (the shape of the test above)
    const output = { kind: 'check', status: 'fail', failure_kind: 'rules', message: 'guard test/docs.test.js fails: README.md is out of date', cause: 'test/docs.test.js fails' };
    const scope = { output, vars: {}, inputs: { task: 'x', mode: 'autonomous' }, worktree_dir: REPO };
    const route = step.transitions.find((tr) => tr.when === undefined || evalExpr(tr.when, scope));
    assert.equal(route && route.goto, 'develop');
    const develop = wf.steps.find((s) => s.id === 'develop');
    assert.match(String(develop.prompt || ''), /steps\.rule_check\.output\.message/, 'develop is shown the guard\'s message');
  });
}

// the guards the issue names, each matched by its test file
const EXPECTED_GUARDS = [
  ['docs generated (README tables)', /(^|\/)docs\.test\.js$/],
  ['docs fragments', /(^|\/)docs-fragments\.test\.js$/],
  ['typecheck CHECKED ratchet', /(^|\/)typecheck-[\w-]+\.test\.js$/],
  ['file-size ratchet', /(^|\/)file-size-ratchet-334\.test\.js$/],
  ['800-line cap of the engine run modules', /(^|\/)engine-run-split-250\.test\.js$/],
  ['i18n on every screen', /(^|\/)i18n-every-screen-330\.test\.js$/],
  ['contract fixture per channel', /(^|\/)contract-harness-339\.test\.js$/],
  ['E2E inventory', /(^|\/)e2e-inventory\.test\.js$/],
  ['E2E screen suites', /(^|\/)e2e-screen[\w-]*\.test\.js$/],
  ['queue readers', /(^|\/)queue-readers-446\.test\.js$/],
  ['open source', /(^|\/)open-source\.test\.js$/],
  ['platform literals', /(^|\/)platform-literals-351\.test\.js$/],
  ['bare controls', /(^|\/)bare-controls-383\.test\.js$/],
];

test('#235 test/guards.json lists the deterministic guards the issue names', () => {
  const list = JSON.parse(fs.readFileSync(path.join(REPO, 'test', 'guards.json'), 'utf8'));
  const missing = EXPECTED_GUARDS.filter(([, re]) => !list.some((f) => re.test(f))).map(([label]) => label);
  assert.deepEqual(missing, [], 'guards missing from test/guards.json');
});

test('#235 every guard of test/guards.json is an existing test file the suite still runs (none slow)', () => {
  const list = JSON.parse(fs.readFileSync(path.join(REPO, 'test', 'guards.json'), 'utf8'));
  assert.ok(Array.isArray(list) && list.length > 0);
  assert.deepEqual(list.filter((f) => !fs.existsSync(path.join(REPO, f))), [], 'listed guards that do not exist');
  assert.deepEqual(list.filter((f) => !/\.test\.js$/.test(f) || /(^|\/)slow\//.test(f)), [], 'a guard is a fast *.test.js file, never a slow one');
  assert.deepEqual([...list].sort(), list, 'one item per line, sorted');
});
