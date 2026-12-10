// #519: the kept-work dialog (packages/engine/service/areas/resume.js keptWorkQuestion) was English whatever the
// interface language. It now reads in the interface language the service applies (interface-language.js), the
// same way OS notifications do; in English it stays word for word what #288 asserts. Its `error` form (the engine's
// errors: a refused roadmap item, the Oracle, the Product Owner) stays English, as engine errors do (decisions.md).
// A step keeps the name its workflow gives it (`display`) unless that is still the catalog's English (I18n.keyed).
// Fixture as in kept-work-288.test.js: an interrupted run of one issue that kept one commit on its branch.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const I18n = require('@craftorio/shared/i18n');
const { ISSUE_WORKFLOW, makeService, roadmapProject, until } = require('./helpers');

const WORKFLOW = `apiVersion: craftorio/v1
kind: Workflow
metadata:
  name: fixture-kept
inputs:
  task: { type: string, required: true }
  repo_path: { type: string, required: true }
  issues: { type: array, default: [] }
agents:
  a: { provider: claude, model: m, session: ephemeral }
steps:
  - id: plan
    agent: a
    prompt: "plan"
  - id: evidence
    agent: a
    prompt: "evidence"
`;

function keptRepo(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'svc-kept519-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', ...args], { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  git('init', '-q');
  fs.writeFileSync(path.join(dir, 'widget.js'), 'one\n');
  git('add', '.');
  git('commit', '-q', '-m', 'first');
  git('update-ref', 'refs/remotes/origin/main', git('rev-parse', 'HEAD'));
  git('checkout', '-q', '-b', 'feature');
  fs.writeFileSync(path.join(dir, 'widget.js'), 'one\nown\n');
  git('add', '.');
  git('commit', '-q', '-m', 'own');
  return dir;
}

const T0 = Date.parse('2026-09-30T10:00:00.000Z');
const at = (s) => new Date(T0 + s * 1000).toISOString();
const issue = { number: 519, url: 'https://github.com/o/r/issues/519', title: 'Issue 519' };

// an interrupted run of `of` (issue 519 by default) on `file`: `steps[0]` done, stopped at `steps[1]`
function fabricate(ws, runId, worktreeDir, { file = 'fixture-kept.yaml', of = issue, steps = ['plan', 'evidence'] } = {}) {
  const dir = path.join(ws.runs, runId);
  fs.mkdirSync(dir, { recursive: true });
  const workflow = file.replace(/\.yaml$/, '');
  const ev = [
    { ts: at(0), type: 'workflow.started', run_id: runId, workflow, file, inputs: { task: 't' }, mock: false, issues: [of] },
    { ts: at(1), type: 'worktree.ready', dir: worktreeDir, base: 'main', branch: 'feature' },
    { ts: at(2), type: 'step.started', step_id: steps[0], agent: 'a' },
    { ts: at(120), type: 'session.message_received', session_id: 's1', turn: 1, step_id: steps[0], text: 'ok', cost_usd: 0.5 },
    { ts: at(120), type: 'step.finished', step_id: steps[0] },
    { ts: at(121), type: 'step.started', step_id: steps[1], agent: 'a' },
  ];
  fs.writeFileSync(path.join(dir, 'events.jsonl'), `${ev.map((e) => JSON.stringify(e)).join('\n')}\n`);
  fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify({
    run_id: runId, workflow, status: 'interrupted', started_at: at(0), finished_at: at(200), duration_ms: 200000,
    issues: [of], inputs: { task: 't' }, sessions: [{ id: 's1', agent: 'a', cost_usd: 0.5 }],
  }));
}

async function keptIn(t, lang) {
  const { service, api } = makeService(t);
  const ws = service.workspace();
  fs.writeFileSync(path.join(ws.workflows, 'fixture-kept.yaml'), WORKFLOW);
  fabricate(ws, '20260930-100000-kept519a01', keptRepo(t));
  const was = I18n.getLanguage();
  I18n.setLanguage(lang);
  t.after(() => I18n.setLanguage(was));
  const out = await api['run:start']({ file: 'fixture-kept.yaml', inputs: { task: 't', repo_path: '.' }, mock: true, issues: [issue] });
  assert.ok(out.kept, `a kept-work question: ${JSON.stringify(out).slice(0, 300)}`);
  return out.kept;
}

const ENGLISH = /\b(a run stopped at|The app closed while|Done: |Left: |Spent |of its own on its branch|Based on today|Start over|Resume: goes on)\b/;

test('#519 pt-BR: the kept-work dialog reads in Portuguese (title, reason, details and choices)', async (t) => {
  const kept = await keptIn(t, 'pt-BR');
  const all = [kept.title, kept.message, ...kept.details, ...kept.choices.flatMap((c) => [c.label, c.line, c.title || ''])].join('\n');
  assert.doesNotMatch(all, ENGLISH, all);
  assert.equal(kept.title, '#519: uma execução parou em Evidências');
  assert.match(kept.message, /^O app fechou enquanto ela executava Evidências\. Feito: Plan\./);
  assert.deepEqual(kept.choices.map((c) => c.label), ['Recomeçar', 'Retomar']);
});

test('#519 English: the kept-work dialog keeps its words', async (t) => {
  const kept = await keptIn(t, 'en');
  assert.equal(kept.title, '#519: a run stopped at Evidence');
  assert.match(kept.message, /^The app closed while it ran Evidence\. Done: Plan\. Left: Evidence\. Spent US\$0\.50 in \d+ min\./);
  assert.match(kept.details[0], /^1 commit of its own on its branch \(run 20260930-100000-kept519a01, /);
  assert.deepEqual(kept.choices.map((c) => c.label), ['Start over', 'Resume']);
});

// review: the question's English form (`error`) is what the engine's errors carry; in pt-BR the dialog reads in
// Portuguese and the error stays English, never half and half
const PORTUGUESE = /\b(execução|parou|Feito|Falta|Gastou|Recomeçar|Retomar|próprio|fechou)\b/;

test('#519 pt-BR: the kept-work question carries its English form for errors', async (t) => {
  const kept = await keptIn(t, 'pt-BR');
  assert.equal(kept.error.title, '#519: a run stopped at Evidence');
  assert.match(kept.error.text, /^The app closed while it ran Evidence\. Done: Plan\. Left: Evidence\. Spent US\$0\.50 in \d+ min\. 1 commit of its own on its branch/);
  assert.doesNotMatch(kept.error.text, PORTUGUESE, kept.error.text);
});

test('#519 pt-BR: a roadmap item refused by kept work records an error all in English (roadmap.json, log, notification)', async (t) => {
  const { service, api } = makeService(t);
  const ws = service.workspace();
  fs.writeFileSync(path.join(ws.workflows, 'fixture-issue.yaml'), ISSUE_WORKFLOW);
  const p = await roadmapProject(api, ws, t, [1], 'kept519r');
  await api['roadmap:save']({ projectId: p.id, stages: [{ items: [{ workflow: 'fixture-issue.yaml', number: 1, mock: true }] }] });
  const one = { number: 1, url: 'https://github.com/o/r/issues/1', title: 'Issue 1' };
  fabricate(ws, '20260930-100000-kept519r01', keptRepo(t), { file: 'fixture-issue.yaml', of: one, steps: ['work', 'review'] });
  const was = I18n.getLanguage();
  I18n.setLanguage('pt-BR');
  t.after(() => I18n.setLanguage(was));
  await api['roadmap:start']({ projectId: p.id, simulated: true });
  await until(() => api['roadmap:get']({ projectId: p.id }).state === 'paused');
  const item = api['roadmap:get']({ projectId: p.id }).stages[0].items[0];
  assert.match(item.error || '', /^#1: a run stopped at \w.*Choose with Retry on the roadmap item/, item.error);
  assert.doesNotMatch(item.error, PORTUGUESE, item.error);
});

// review: a step the owner named in a workflow of a bundled one's file name keeps its name; a step still named as
// shipped (the catalog's English) reads in pt-BR
test('#519 pt-BR: the step names of a workflow named as a bundled one: the owner\'s stays, the shipped one is translated', async (t) => {
  const { service, api } = makeService(t);
  const ws = service.workspace();
  fs.writeFileSync(path.join(ws.workflows, 'feature.yaml'), WORKFLOW
    .replace('name: fixture-kept', 'name: feature')
    .replace('  - id: plan\n', '  - id: build\n    display: Compile the app\n')
    .replace('  - id: evidence\n', '  - id: code_review\n'));
  fabricate(ws, '20260930-100000-kept519f01', keptRepo(t), { file: 'feature.yaml', steps: ['build', 'code_review'] });
  const was = I18n.getLanguage();
  I18n.setLanguage('pt-BR');
  t.after(() => I18n.setLanguage(was));
  const out = await api['run:start']({ file: 'feature.yaml', inputs: { task: 't', repo_path: '.' }, mock: true, issues: [issue] });
  assert.equal(out.kept?.title, '#519: uma execução parou em Revisão de código');
  assert.match(out.kept.message, /Feito: Compile the app\./);
  assert.match(out.kept.error.text, /^The app closed while it ran Code review\. Done: Compile the app\./);
});
