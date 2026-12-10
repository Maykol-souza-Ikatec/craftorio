// #279 acceptance tests (written before the code): a `commit-message` skill says how a run writes its commit
// messages (`type(scope)!: subject (#n)`, the type from the issue's `type:*` label or the workflow, the scope from
// `area:*`, an imperative subject, a body that says why, the BREAKING CHANGE / Closes / co-author footers, nothing
// secret or local, and the project's own convention first). It is given to every agent that commits in the bundled
// workflows, and the feature workflow gets a guard step, `commit_check`, beside rule_check, that sends a bad
// message back to the developer like a rule finding.
// Read from the bundled skills and workflow YAML, through the engine's workflow loader.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadWorkflow } = require('../../engine/workflow');

const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const SKILL_FILE = path.join(ROOT, 'skills', 'commit-message', 'SKILL.md');
const skillText = () => {
  assert.ok(fs.existsSync(SKILL_FILE), 'skills/commit-message/SKILL.md exists');
  return fs.readFileSync(SKILL_FILE, 'utf8');
};
const agentSkills = (file, agent) => {
  const a = loadWorkflow(path.join(ROOT, ...file.split('/'))).agents?.[agent];
  assert.ok(a, `${file} has a ${agent} agent`);
  return (a.skills || []).map((s) => (typeof s === 'string' ? s : s.name || s.id)).filter(Boolean);
};

test('#279 the commit-message skill has its frontmatter (name, description)', () => {
  const text = skillText().replace(/\r\n/g, '\n');
  const front = /^---\n([\s\S]*?)\n---/.exec(text);
  assert.ok(front, 'frontmatter');
  assert.match(front[1], /^name: commit-message$/m);
  assert.match(front[1], /^description: \S/m);
});

test('#279 the skill states the format, the breaking marker and the footers', () => {
  const text = skillText();
  assert.match(text, /type\(scope\)!?: subject \(#n\)/);
  assert.match(text, /BREAKING CHANGE:/);
  assert.match(text, /Closes #/);
  assert.match(text, /Co-Authored-By/i);
});

test('#279 the skill takes the type from type:* (or the workflow) and the scope from area:*', () => {
  const text = skillText();
  assert.match(text, /type:\*?/);
  assert.match(text, /area:\*?/);
  for (const t of ['feat', 'fix', 'refactor', 'docs', 'test', 'chore']) assert.match(text, new RegExp(`\\b${t}\\b`), t);
});

test('#279 the skill says the project\'s own convention wins (commitlint, CONTRIBUTING)', () => {
  const text = skillText();
  assert.match(text, /commitlint/i);
  assert.match(text, /CONTRIBUTING/);
});

test('#279 the skill says secrets and local paths never go in a message', () => {
  const text = skillText();
  assert.match(text, /secret/i);
  assert.match(text, /path/i);
});

for (const [file, agents] of [
  ['workflows/feature.yaml', ['developer', 'test_writer', 'healer']],
  ['workflows/fix.yaml', ['developer']],
  ['workflows/refactor.yaml', ['developer', 'test_writer']],
]) {
  test(`#279 every agent that commits in ${file} gets the commit-message skill`, () => {
    for (const agent of agents) {
      assert.ok(agentSkills(file, agent).includes('commit-message'), `${file} ${agent}: ${agentSkills(file, agent).join(', ')}`);
    }
  });
}

test('#279 the feature workflow checks the run\'s commit messages (commit_check) and sends a failure back to develop', () => {
  const wf = loadWorkflow(path.join(ROOT, 'workflows', 'feature.yaml'));
  const step = (wf.steps || []).find((s) => s.id === 'commit_check');
  assert.ok(step, 'workflows/feature.yaml has a commit_check step');
  const text = JSON.stringify(step);
  assert.match(text, /"goto":"develop"/, 'a failing commit check goes back to the developer');
  assert.equal(step.agent ?? null, null, 'the guard runs without an agent');
});
