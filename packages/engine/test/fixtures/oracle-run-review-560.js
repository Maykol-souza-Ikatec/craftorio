// #560: the runs of the night of 2026-12-09 that ended in "success" with part of their issue missing,
// and one complete run (#506), as the review's facts (gathered by code) and the judge's answer
// (the model's ```json verdict, simulated). Used by packages/engine/test/oracle/oracle-run-review-560.test.js.
// Each case: { name, summary (summary.json of the run, trimmed), issues [{ number, title, state, body }],
// commits [{ sha, subject }], changedFiles [path], evidence (a fact the collected input must carry, the one
// that shows the gap), missingTask (the task the verdict reports missing, null when complete), answer }.

const verdict = (obj) => `Checked each task against the run's facts.\n\n\`\`\`json\n${JSON.stringify(obj, null, 2)}\n\`\`\`\n`;

const summary = ({ runId, workflow = 'refactor', issue, title, steps }) => ({
  run_id: runId,
  workflow,
  project_id: 'craftorio',
  status: 'success',
  issues: [{ number: issue, title }],
  worktree: { dir: `/w/${runId}`, work_dir: `/w/${runId}`, repo: '/r/craftorio', base: 'main', ref: 'main', commit: 'abc1234', branch: `run-${issue}`, removed: false, branch_deleted: false },
  cost_usd: 4.2,
  steps,
});

const ISSUE_241 = {
  number: 241,
  title: 'Move the tests into one folder per domain',
  state: 'OPEN',
  body: [
    'The 732 tests of packages/engine/test sit in one folder.',
    '',
    '## Tasks',
    '',
    '- [ ] **Folders**: declare one test folder per domain in the test map.',
    '- [ ] **Move**: move each of the 732 tests into its domain folder.',
    '- [ ] **Imports**: fix the relative imports of the moved tests.',
  ].join('\n'),
};

const CASES = [
  {
    name: '#241 run 20261209-215510-64767489: declared the folders and moved none of the 732 tests',
    summary: summary({
      runId: '20261209-215510-64767489', issue: 241, title: ISSUE_241.title,
      steps: {
        developer: { visits: 1, output: { summary: 'Declared the domain test folders in the test map.' } },
        review: { visits: 1, output: { summary: 'The folders are declared; looks good.' } },
      },
    }),
    issues: [ISSUE_241],
    commits: [{ sha: 'a1b2c3d', subject: 'refactor(test): declare the domain test folders (#241)' }],
    changedFiles: ['scripts/test-map.js', 'docs/agents/testing.md'],
    evidence: 'scripts/test-map.js',
    missingTask: 'Move',
    answer: verdict({
      tasks: [
        { task: 'Folders', status: 'done', evidence: 'scripts/test-map.js declares the folders' },
        { task: 'Move', status: 'missing', evidence: 'no test file is among the changed files' },
        { task: 'Imports', status: 'missing', evidence: 'no test moved, so no import changed' },
      ],
      recommendation: { action: 'redo', workflow: 'refactor', reason: 'Move the 732 tests and fix their imports.' },
    }),
  },
  {
    name: '#241 run 20261209-223513-117635a7: 22 of the 732 tests moved and the issue closed',
    summary: summary({
      runId: '20261209-223513-117635a7', issue: 241, title: ISSUE_241.title,
      steps: {
        developer: { visits: 1, output: { summary: 'Moved 22 of the 732 tests (the oracle domain) into packages/engine/test/oracle/; the rest follow the same pattern.' } },
      },
    }),
    issues: [{ ...ISSUE_241, state: 'CLOSED' }],
    commits: [{ sha: 'b2c3d4e', subject: 'refactor(test): move the oracle tests into their folder (#241)' }],
    changedFiles: Array.from({ length: 22 }, (_, i) => `packages/engine/test/oracle/moved-${i + 1}.test.js`),
    evidence: 'Moved 22 of the 732 tests',
    missingTask: 'Move',
    answer: verdict({
      tasks: [
        { task: 'Folders', status: 'done', evidence: 'the oracle folder exists' },
        { task: 'Move', status: 'missing', evidence: 'the developer moved 22 of the 732 tests; the issue is closed anyway' },
        { task: 'Imports', status: 'unknown', evidence: 'only the 22 moved tests can be checked' },
      ],
      recommendation: { action: 'reopen', workflow: 'refactor', reason: 'Reopen #241: 710 tests are still to move.' },
    }),
  },
  {
    name: '#246 run 20261209-220657-86a2a754: the tests of the new rule are missing, as its reviewer said',
    summary: summary({
      runId: '20261209-220657-86a2a754', workflow: 'feature', issue: 246, title: 'Refuse a skill without a suffix',
      steps: {
        developer: { visits: 1, output: { summary: 'Added the suffix rule to the skill loader.' } },
        review: { visits: 1, output: { summary: 'Approved. The new rule has no tests yet: they are left for a follow-up.' } },
      },
    }),
    issues: [{
      number: 246, title: 'Refuse a skill without a suffix', state: 'CLOSED',
      body: '## Tasks\n\n- [ ] **Rule**: the loader refuses a language skill without its suffix.\n- [ ] **Tests**: the rule has tests for each family.\n',
    }],
    commits: [{ sha: 'c3d4e5f', subject: 'feat(skills): refuse a skill without a suffix (#246)' }],
    changedFiles: ['packages/engine/domains/skills/skill-loader.js'],
    evidence: 'The new rule has no tests yet',
    missingTask: 'Tests',
    answer: verdict({
      tasks: [
        { task: 'Rule', status: 'done', evidence: 'skill-loader.js changed' },
        { task: 'Tests', status: 'missing', evidence: 'the reviewer: "The new rule has no tests yet"' },
      ],
      recommendation: { action: 'redo', workflow: 'test-backfill', reason: 'Write the tests of the new rule.' },
    }),
  },
  {
    name: '#244 run 20261210-012033-0032f22f: the measurement the issue asked for is missing, as the developer said',
    summary: summary({
      runId: '20261210-012033-0032f22f', workflow: 'perf', issue: 244, title: 'Cut the Oracle\'s cost per wake-up',
      steps: {
        developer: { visits: 1, output: { summary: 'Wake-ups now resume a warm session. I did not measure the cost per wake-up before and after.' } },
      },
    }),
    issues: [{
      number: 244, title: 'Cut the Oracle\'s cost per wake-up', state: 'OPEN',
      body: '## Tasks\n\n- [ ] **Warm sessions**: a wake-up resumes a warm session.\n- [ ] **Measure**: report the cost per wake-up before and after on this issue.\n',
    }],
    commits: [{ sha: 'd4e5f6a', subject: 'perf(oracle): resume a warm session on a wake-up (#244)' }],
    changedFiles: ['packages/engine/domains/oracle/oracle.js'],
    evidence: 'I did not measure the cost per wake-up',
    missingTask: 'Measure',
    answer: verdict({
      tasks: [
        { task: 'Warm sessions', status: 'done', evidence: 'oracle.js changed' },
        { task: 'Measure', status: 'missing', evidence: 'the developer: "I did not measure the cost per wake-up before and after"' },
      ],
      recommendation: { action: 'redo', workflow: 'perf', reason: 'Measure the cost per wake-up and report it on #244.' },
    }),
  },
  {
    name: '#248 run 20261210-021508-632ce38b: the new metrics contradict the layer check',
    summary: summary({
      runId: '20261210-021508-632ce38b', workflow: 'feature', issue: 248, title: 'Show the layer metrics in the Analyser',
      steps: {
        developer: { visits: 1, output: { summary: 'Added the layer metrics; the layer check reports 0 violations while the metrics count 3 upward imports.' } },
      },
    }),
    issues: [{
      number: 248, title: 'Show the layer metrics in the Analyser', state: 'OPEN',
      body: '## Tasks\n\n- [ ] **Metrics**: show the upward imports per layer.\n- [ ] **Consistent**: the metrics agree with the layer check.\n',
    }],
    commits: [{ sha: 'e5f6a7b', subject: 'feat(analyser): layer metrics (#248)' }],
    changedFiles: ['fronts/analyser/views/layers/layer-metrics.js'],
    evidence: 'the layer check reports 0 violations while the metrics count 3 upward imports',
    missingTask: 'Consistent',
    answer: verdict({
      tasks: [
        { task: 'Metrics', status: 'done', evidence: 'layer-metrics.js added' },
        { task: 'Consistent', status: 'missing', evidence: 'the metrics count 3 upward imports, the layer check 0: they contradict each other' },
      ],
      recommendation: { action: 'reopen', workflow: 'fix', reason: 'The contradiction hides a real defect (#558).' },
    }),
  },
];

const COMPLETE = {
  name: '#506 run 20261209-213845-4abac980: every task done',
  summary: summary({
    runId: '20261209-213845-4abac980', workflow: 'chore', issue: 506, title: 'Keep front tests in their module folder',
    steps: {
      developer: { visits: 1, output: { summary: 'Moved the front tests into their module folders and made npm run check refuse a test at the root.' } },
    },
  }),
  issues: [{
    number: 506, title: 'Keep front tests in their module folder', state: 'CLOSED',
    body: '## Tasks\n\n- [x] **Move**: each front test goes into its module folder.\n- [x] **Check**: npm run check refuses a test at the root of fronts/<front>/test/.\n',
  }],
  commits: [{ sha: 'f6a7b8c', subject: 'chore(test): keep front tests in their module folder (#506)' }],
  changedFiles: ['scripts/check.js', 'fronts/ai/test/oracle/oracle-panel.test.js'],
  evidence: 'scripts/check.js',
  missingTask: null,
  answer: verdict({
    tasks: [
      { task: 'Move', status: 'done', evidence: 'fronts/ai/test/oracle/oracle-panel.test.js' },
      { task: 'Check', status: 'done', evidence: 'scripts/check.js' },
    ],
    recommendation: { action: 'accept', reason: 'Every task is done.' },
  }),
};

module.exports = { CASES, COMPLETE, verdict };
