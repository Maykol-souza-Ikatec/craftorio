// #158: a run of a private security issue (a finding of a public repository kept in the local backlog, labelled
// `security`) writes its commit messages and PR description without the vulnerability's details (e.g. "Update
// lodash to 4.17.21"): the public history must not announce an unfixed vulnerability. Acceptance tests, written
// before the code.
// Contract: backlog.runInputs(item, wf, folder) (packages/engine/domains/backlog/backlog.js), the inputs of a run
// started for a roadmap item (service/areas/roadmap.js): for an item that is a local issue (no url) labelled
// `security`, the `task` tells the agent to keep its commit messages and its PR description neutral, without the
// vulnerability's details (no CVE, no description of the flaw); a regular issue's task gets no such instruction.
const test = require('node:test');
const assert = require('node:assert/strict');
const backlog = require('../../domains/backlog/backlog');

const WF = { inputs: { task: {} } };
const BODY = 'lodash 4.17.20 has a command injection (CVE-2021-23337) and a ReDoS (CVE-2020-28500). Upgrade to 4.17.21.';
const localIssue = (labels) => ({ number: 3, title: 'Security: upgrade lodash 4.17.20 → 4.17.21 (CVE-2021-23337, CVE-2020-28500)', url: null, body: BODY, labels, inputs: {} });

// a sentence of the task that asks for neutral commits and PR text
const neutralSentence = (task) => String(task).split(/(?<=[.!?\n])\s+/).find((s) => /commit/i.test(s) && /\bPR\b|pull request|MR\b|merge request/i.test(s)) || '';

test('#158 a local security issue: the run\'s task asks for commit messages and a PR description without the vulnerability\'s details', () => {
  const { task } = backlog.runInputs(localIssue([{ name: 'security', color: null }]), WF, '/work/demo');
  const said = neutralSentence(task);
  assert.notEqual(said, '', 'a sentence names the commit messages and the PR');
  assert.match(said, /vulnerab|CVE|detail/i);
  assert.match(said, /\b(do not|don't|never|without|no)\b/i);
});

test('#158 a group item with a local security issue: its section of the task carries the neutral-commit instruction', () => {
  const security = { ...localIssue([{ name: 'security', color: null }]), number: 3 };
  const regular = { number: 4, title: 'Dark mode', url: null, body: 'Add a toggle to Settings.', labels: [{ name: 'bug', color: null }] };
  const { task } = backlog.runInputs({ title: 'Stage work', inputs: {}, issues: [security, regular] }, WF, '/work/demo');
  const sections = String(task).split(/^## \d+\. /m).slice(1);
  assert.equal(sections.length, 2, task);
  const of = (n) => sections.find((s) => s.startsWith(`#${n} `)) || '';
  assert.notEqual(neutralSentence(of(3)), '', 'the security issue\'s section asks for neutral commits and PR text');
  assert.equal(neutralSentence(of(4)), '', 'the regular issue\'s section does not');
});

test('#158 a regular local issue: no such instruction in its task', () => {
  const { task } = backlog.runInputs({ ...localIssue([{ name: 'bug', color: null }]), title: 'Dark mode', body: 'Add a toggle to Settings.' }, WF, '/work/demo');
  assert.equal(neutralSentence(task), '');
  assert.doesNotMatch(task, /vulnerab|CVE/i);
});
