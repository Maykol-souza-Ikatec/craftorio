// #519: the kept-work dialog (packages/engine/service/areas/resume.js keptWorkQuestion) was English whatever the
// interface language. It now reads in the interface language the service applies (interface-language.js), the
// same way OS notifications do; in English it stays word for word what #288 asserts. Fixture as in
// kept-work-288.test.js: an interrupted run of one issue that kept one commit on its branch.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const I18n = require('@craftorio/shared/i18n');
const { makeService } = require('./helpers');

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

function fabricate(ws, runId, worktreeDir) {
  const dir = path.join(ws.runs, runId);
  fs.mkdirSync(dir, { recursive: true });
  const ev = [
    { ts: at(0), type: 'workflow.started', run_id: runId, workflow: 'fixture-kept', file: 'fixture-kept.yaml', inputs: { task: 't' }, mock: false, issues: [issue] },
    { ts: at(1), type: 'worktree.ready', dir: worktreeDir, base: 'main', branch: 'feature' },
    { ts: at(2), type: 'step.started', step_id: 'plan', agent: 'a' },
    { ts: at(120), type: 'session.message_received', session_id: 's1', turn: 1, step_id: 'plan', text: 'ok', cost_usd: 0.5 },
    { ts: at(120), type: 'step.finished', step_id: 'plan' },
    { ts: at(121), type: 'step.started', step_id: 'evidence', agent: 'a' },
  ];
  fs.writeFileSync(path.join(dir, 'events.jsonl'), `${ev.map((e) => JSON.stringify(e)).join('\n')}\n`);
  fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify({
    run_id: runId, workflow: 'fixture-kept', status: 'interrupted', started_at: at(0), finished_at: at(200), duration_ms: 200000,
    issues: [issue], inputs: { task: 't' }, sessions: [{ id: 's1', agent: 'a', cost_usd: 0.5 }],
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
  assert.equal(kept.title, '#519: uma execução parou em Evidence');
  assert.match(kept.message, /^O app fechou enquanto ela rodava Evidence\. Feito: Plan\./);
  assert.deepEqual(kept.choices.map((c) => c.label), ['Recomeçar', 'Retomar']);
});

test('#519 English: the kept-work dialog keeps its words', async (t) => {
  const kept = await keptIn(t, 'en');
  assert.equal(kept.title, '#519: a run stopped at Evidence');
  assert.match(kept.message, /^The app closed while it ran Evidence\. Done: Plan\. Left: Evidence\. Spent US\$0\.50 in \d+ min\./);
  assert.match(kept.details[0], /^1 commit of its own on its branch \(run 20260930-100000-kept519a01, /);
  assert.deepEqual(kept.choices.map((c) => c.label), ['Start over', 'Resume']);
});
