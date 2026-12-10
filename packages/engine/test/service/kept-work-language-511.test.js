// #511: the kept-work question (packages/engine/service/areas/resume.js keptWorkQuestion) speaks the
// interface language: in pt-BR its title, message, details and choices come from the catalog
// (kept_work_dialog.*), the failure's own line and the run id stay as they are; the
// one-line `text` stays English, since it goes into engine errors. In English nothing changes.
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
  - id: merge
    agent: a
    prompt: "merge"
`;

// a repo on branch `feature`, 2 commits of its own ahead of `main`
function keptRepo(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'svc-kept511-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', ...args], { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  git('init', '-q');
  fs.writeFileSync(path.join(dir, 'widget.js'), 'one\n');
  git('add', '.');
  git('commit', '-q', '-m', 'first');
  git('update-ref', 'refs/remotes/origin/main', git('rev-parse', 'HEAD'));
  git('checkout', '-q', '-b', 'feature');
  for (let i = 0; i < 2; i++) {
    fs.writeFileSync(path.join(dir, 'widget.js'), `one\nown${i}\n`);
    git('add', '.');
    git('commit', '-q', '-m', `own ${i}`);
  }
  return dir;
}

const T0 = Date.parse('2026-09-30T10:00:00.000Z');
const at = (s) => new Date(T0 + s * 1000).toISOString();
const issue = { number: 3, url: 'https://github.com/o/r/issues/3', title: 'Issue 3' };

// a run that finished plan ($1.25) and failed at evidence
function fabricate(ws, runId, worktreeDir) {
  const dir = path.join(ws.runs, runId);
  fs.mkdirSync(dir, { recursive: true });
  const error = 'Tests failed: 3 of 10\n    at check (spec/widget.spec.js:12)';
  const ev = [
    { ts: at(0), type: 'workflow.started', run_id: runId, workflow: 'fixture-kept', file: 'fixture-kept.yaml', inputs: { task: 't' }, mock: false, issues: [issue] },
    { ts: at(1), type: 'worktree.ready', dir: worktreeDir, base: 'main', branch: 'feature' },
    { ts: at(2), type: 'step.started', step_id: 'plan', agent: 'a' },
    { ts: at(120), type: 'session.message_received', session_id: 's1', turn: 1, step_id: 'plan', text: 'ok', cost_usd: 1.25 },
    { ts: at(120), type: 'step.finished', step_id: 'plan' },
    { ts: at(121), type: 'step.started', step_id: 'evidence', agent: 'a' },
    { ts: at(740), type: 'step.finished', step_id: 'evidence', error: true, output: { error } },
    { ts: at(750), type: 'workflow.finished', status: 'failed', error, summary: { cost_usd: 1.25, duration_ms: 750000 } },
  ];
  fs.writeFileSync(path.join(dir, 'events.jsonl'), `${ev.map((e) => JSON.stringify(e)).join('\n')}\n`);
  fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify({
    run_id: runId, workflow: 'fixture-kept', status: 'failed', error, started_at: at(0), finished_at: at(750), duration_ms: 750000,
    issues: [issue], inputs: { task: 't' }, sessions: [{ id: 's1', agent: 'a', cost_usd: 1.25 }],
  }));
}

async function ask(t, lang) {
  const { service, api } = makeService(t);
  const ws = service.workspace();
  fs.writeFileSync(path.join(ws.workflows, 'fixture-kept.yaml'), WORKFLOW);
  fabricate(ws, '20260930-100000-kept511a01', keptRepo(t));
  I18n.setLanguage(lang);
  t.after(() => I18n.setLanguage('en'));
  const out = await api['run:start']({ file: 'fixture-kept.yaml', inputs: { task: 't', repo_path: '.' }, mock: true, issues: [issue] });
  assert.ok(out.kept, `a kept-work question: ${JSON.stringify(out).slice(0, 300)}`);
  return out.kept;
}

test('#511 kept-work question in pt-BR: title, message, details and choices in Portuguese', async (t) => {
  const kept = await ask(t, 'pt-BR');
  // a step without a name of its own is its bundled agent's name in the interface language (#41)
  assert.equal(kept.title, '#3: uma execução parou em Evidências');
  assert.match(kept.message, /^Falhou em Evidências: Tests failed: 3 of 10\./, kept.message);
  assert.match(kept.message, /Feito: Plan\./, kept.message);
  assert.match(kept.message, /Falta: Evidências, Merge\./, kept.message);
  assert.match(kept.message, /Gastou US\$\s1,25 em /, kept.message);
  for (const english of ['Failed at', 'Done:', 'Left:', 'Spent']) assert.equal(kept.message.includes(english), false, `${english}: ${kept.message}`);
  assert.match(kept.details[0], /^2 commits próprios no seu branch \(execução 20260930-100000-kept511a01/, kept.details[0]);
  assert.deepEqual(kept.choices.map((c) => c.label), ['Recomeçar', 'Retomar']);
  assert.match(kept.choices[0].line, /^Recomeçar: /);
  assert.equal(kept.choices[0].title, 'Os commits antigos ficam no seu branch');
  assert.match(kept.choices[1].line, /^Retomar: segue em Evidências com os commits antigos\.$/);
  assert.deepEqual(kept.choices.filter((c) => c.primary).map((c) => c.id), ['resume']);
});

test('#511 kept-work question in pt-BR: its English form (error) stays English (it goes into engine errors)', async (t) => {
  const kept = await ask(t, 'pt-BR');
  assert.match(kept.error.text, /^Failed at Evidence: Tests failed: 3 of 10\. Done: Plan\. Left: Evidence, Merge\. Spent US\$1\.25 in /, kept.error.text);
  assert.match(kept.error.text, /2 commits of its own on its branch/);
  // the roadmap item's error (runs.js refuseDuplicateWork) opens with this English title, not the pt-BR one
  assert.equal(kept.error.title, '#3: a run stopped at Evidence');
  assert.match(kept.error.text, /Start over: a new run from today's main; spends about \$1\.25 again\. Resume: goes on at Evidence with the old commits\.$/);
});

test('#511 kept-work question in English: the same words as before', async (t) => {
  const kept = await ask(t, 'en');
  assert.equal(kept.title, '#3: a run stopped at Evidence');
  assert.match(kept.message, /^Failed at Evidence: Tests failed: 3 of 10\. Done: Plan\. Left: Evidence, Merge\. Spent US\$1\.25 in 12 min\.$/, kept.message);
  assert.deepEqual(kept.choices.map((c) => c.label), ['Start over', 'Resume']);
  assert.equal(kept.choices[0].title, 'The old commits stay in their branch');
});
