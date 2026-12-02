// Screenshot seed of the Run screen's "Security notes" (--view run-security, #203): a finished, successful
// simulated Feature run of the demo project whose code review approved the change and left two
// non-blocking security findings (a medium XSS, a low CSRF on a long path) and one critical blocker the
// screen never lists as a note. --mode clean: the same run with no security finding (no section).
// The send state: --click '[data-security-note="0"]' (the note is filed in the scratch workspace's
// Security tab). Written as features/steps/security-review-notes-203.steps.js seeds its runs.

const fs = require('fs');
const path = require('path');
const { writeEvents } = require('../helpers');

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;
const RUN_SUFFIX = 'secnotes203';

const DEMO_FINDINGS = [
  { cwe: 'CWE-79', severity: 'medium', confidence: 'medium', file: 'src/views/profile.js', line: 42,
    exploit: 'A user who sets a display name with a script tag runs it in the browser of anyone who opens the profile.',
    fix: 'Render the display name with textContent, or escape it in the template.' },
  { cwe: 'CWE-352', severity: 'low', confidence: 'low', file: 'src/routes/settings/notifications/email-preferences.js', line: 118,
    exploit: 'A page on another site could post the preferences form while the user is signed in.',
    fix: 'Check the CSRF token the other settings routes already use.' },
  { cwe: 'CWE-89', severity: 'critical', confidence: 'high', file: 'src/db/orders.js', line: 12,
    exploit: 'An unauthenticated GET /orders?id=1 OR 1=1 returns every order.',
    fix: 'Use a parameterised query.' },
];

function seed({ args, project, ws }) {
  const findings = args.mode === 'clean' ? [] : DEMO_FINDINGS;
  const start = Date.now() - 2 * DAY;
  const at = (m) => new Date(start + m * MIN).toISOString();
  const runId = `${at(0).slice(0, 10).replace(/-/g, '')}-142000-${RUN_SUFFIX}`;
  const inputs = { task: 'Add a profile page with notification settings', repo_path: project.folder || project.repo };
  const session = (id, agent, cost) => ({ id, agent, provider: 'claude', model: 'claude-opus-5-5', status: 'idle', turns: 1, cost_usd: cost });
  const developer = session('s-develop', 'developer', 1.2);
  const reviewer = session('s-review', 'reviewer', 0.4);
  const review = { approved: true, summary: 'The change is correct; the security notes below do not block it.', findings: [], security_findings: findings };
  const inner = [
    { ts: at(1), type: 'step.started', step_id: 'develop', step_type: 'agent', agent: 'developer', visit: 1 },
    { ts: at(1), type: 'session.opened', session_id: developer.id, session: developer },
    { ts: at(20), type: 'session.message_received', session_id: developer.id, step_id: 'develop', text: 'Done.', cost_usd: 1.2, duration_ms: 19 * MIN, session: developer },
    { ts: at(20), type: 'step.finished', step_id: 'develop', visit: 1, duration_ms: 19 * MIN, output: { summary: 'Implemented the task.', branch: 'feature/profile-page', files_changed: DEMO_FINDINGS.map((f) => f.file) } },
    { ts: at(21), type: 'step.started', step_id: 'code_review', step_type: 'agent', agent: 'reviewer', visit: 1 },
    { ts: at(21), type: 'session.opened', session_id: reviewer.id, session: reviewer },
    { ts: at(27), type: 'session.message_received', session_id: reviewer.id, step_id: 'code_review', text: 'Approved.', cost_usd: 0.4, duration_ms: 6 * MIN, session: reviewer },
    { ts: at(27), type: 'step.finished', step_id: 'code_review', visit: 1, duration_ms: 6 * MIN, outcome: 'approved', output: { approved: true, results: { reviewer: review } } },
  ];
  const steps = [{ id: 'develop', type: 'agent', agent: 'developer' }, { id: 'code_review', type: 'agent', agent: 'reviewer' }];
  const dir = path.join(ws.runs, runId);
  writeEvents(dir, runId, [
    { ts: at(0), type: 'workflow.started', workflow: 'feature', file: 'feature.yaml', project_id: project.id, mock: true, inputs, steps },
    ...inner,
    { ts: at(28), type: 'workflow.finished', status: 'success' },
  ]);
  fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify({
    run_id: runId, workflow: 'feature', file: 'feature.yaml', project_id: project.id, mock: true, inputs, status: 'success',
    started_at: at(0), finished_at: at(28), duration_ms: 28 * MIN, sessions: [developer, reviewer],
  }, null, 2));
}

async function open({ args, js, pause, runDirs }) {
  await js(`window.showRun(${JSON.stringify(path.basename(runDirs()[0]))})`);
  // the summary loads the run's events; the notes section shows once they are read
  for (let i = 0; i < 20; i += 1) {
    await pause(500);
    if (args.mode === 'clean' || await js('return !!document.querySelector(\'[data-testid="security-note"]\')')) break;
  }
  await pause(500);
}

module.exports = {
  modes: ['clean'],
  open,
  seed,
};
