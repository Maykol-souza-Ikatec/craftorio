// Steps of features/203-security-review-notes.feature (#203), written before the code: the code review's
// non-blocking security findings ("Security notes") on the run's summary, sent to the Security tab with one
// click. Reused: app.steps.js ("the app is open", "I open {string} in the sidebar"), narrow-panels.steps.js
// ("I open the run {string} from the runs list": ticks "Show simulated", searches, Open run),
// fronts/build/features/steps/projects.steps.js ("I open the project {string} from the Projects screen",
// "I open the {string} project tab"). Locators are roles and data-testid only (skills/ui-conventions).
//
// What the screens expose (the renderer's contract for these steps):
// - data-testid="security-notes" (NEW): on the Run screen's Details, in the run's summary, the "Security
//   notes" section; absent when the review left no security finding;
// - data-testid="security-note" (NEW): one per finding, its text holding the CWE, the severity and the file
//   (file:line); data-sent="true" once it was sent to the Security tab;
// - data-testid="security-note-send" (NEW): the note's one-click button that sends it to the Security tab;
// - data-testid="security-finding" (exists, Security tab) and, inside it, data-testid="security-finding-source"
//   (NEW): where the finding comes from, "from the review" for a sent note.
//
// The seed: a finished, successful simulated Feature run of the demo project, written like
// narrow-panels.steps.js seedRun (events.jsonl, summary.json). Its code_review step.finished output carries
// output.results.reviewer.security_findings (the shape of #203's reviewer output); the review approved, so the
// run went develop → code_review once each, never back to the developer.

const fs = require('fs');
const path = require('path');
const { expect } = require('@playwright/test');
const { Given, When, Then } = require('./fixtures');
const { FEATURE } = require('../support/workflows');
const { LOAD_TIMEOUT, escapeRe, visibleTestId } = require('../support/run-screen');

const MIN = 6e4;

const notesSection = (page) => visibleTestId(page, 'security-notes');
const note = (page, cwe) => notesSection(page).getByTestId('security-note')
  .filter({ hasText: new RegExp(`(^|\\W)${escapeRe(cwe)}(\\W|$)`) }).first();
const securityFinding = (page, cwe) => page.getByTestId('project-page').filter({ visible: true }).first()
  .getByTestId('security-finding').filter({ hasText: new RegExp(`(^|\\W)${escapeRe(cwe)}(\\W|$)`) });

// a non-blocking finding of the reviewer (#203): below high severity, so it never sends the run back
function securityFindingOf(severity, cwe, file) {
  return {
    cwe,
    severity,
    confidence: 'medium',
    exploit: `An attacker could reach ${file} with crafted input (${cwe}).`,
    file,
    line: 12,
    fix: `Validate and encode the input in ${file}.`,
  };
}

function seedReviewedRun(e2e, suffix, securityFindings) {
  if (!e2e.scratch || !e2e.project) throw new Error('no demo project: open the app first');
  const start = Date.now() - 2 * 864e5;
  const runId = `${new Date(start).toISOString().slice(0, 10).replace(/-/g, '')}-142000-${suffix}`;
  const dir = path.join(e2e.scratch, 'workspace', 'runs', runId);
  const at = (m) => new Date(start + m * MIN).toISOString();
  const projectId = e2e.project.id;
  const task = `Add a settings page (${suffix})`;
  const workflow = FEATURE.name;
  const session = (agent) => ({ agent, provider: 'claude', model: 'claude-opus-5-5' });
  const review = {
    approved: true,
    summary: 'The change is correct; security notes below do not block it.',
    findings: [],
    security_findings: securityFindings,
  };
  const inner = [
    { ts: at(1), type: 'step.started', step_id: 'develop', step_type: 'agent', agent: 'developer', visit: 1 },
    { ts: at(1), type: 'session.opened', session_id: 's-develop', session: session('developer') },
    { ts: at(20), type: 'session.message_received', session_id: 's-develop', step_id: 'develop', text: 'Done.', cost_usd: 0.1, duration_ms: 19 * MIN, session: session('developer') },
    { ts: at(20), type: 'step.finished', step_id: 'develop', visit: 1, duration_ms: 19 * MIN, output: { summary: 'Implemented the task.', branch: `feature/${suffix}`, files_changed: securityFindings.map((f) => f.file) } },
    { ts: at(21), type: 'step.started', step_id: 'code_review', step_type: 'agent', agent: 'reviewer', visit: 1 },
    { ts: at(21), type: 'session.opened', session_id: 's-review', session: session('reviewer') },
    { ts: at(27), type: 'session.message_received', session_id: 's-review', step_id: 'code_review', text: 'Approved.', cost_usd: 0.05, duration_ms: 6 * MIN, session: session('reviewer') },
    { ts: at(27), type: 'step.finished', step_id: 'code_review', visit: 1, duration_ms: 6 * MIN, outcome: 'approved', output: { approved: true, results: { reviewer: review } } },
  ];
  const steps = [
    { id: 'develop', type: 'agent', agent: 'developer' },
    { id: 'code_review', type: 'agent', agent: 'reviewer' },
  ];
  const end = 28;
  const events = [
    { ts: at(0), type: 'workflow.started', run_id: runId, workflow, file: FEATURE.file, project_id: projectId, mock: true, inputs: { task }, steps },
    ...inner,
    { ts: at(end), type: 'workflow.finished', run_id: runId, status: 'success' },
  ].map((e, i) => ({ seq: i + 1, run_id: runId, ...e }));
  const files = {
    'events.jsonl': `${events.map((e) => JSON.stringify(e)).join('\n')}\n`,
    'summary.json': JSON.stringify({
      run_id: runId, workflow, project_id: projectId, mock: true, inputs: { task }, status: 'success',
      started_at: at(0), finished_at: at(end), duration_ms: end * MIN, sessions: [],
    }, null, 2),
  };
  for (const [rel, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), content);
  }
  return runId;
}

Given('the demo project has a finished run {string} whose code review left a {string} security note {string} on {string}', async ({ e2e }, suffix, severity, cwe, file) => {
  seedReviewedRun(e2e, suffix, [securityFindingOf(severity, cwe, file)]);
});

Given('the demo project has a finished run {string} whose code review left no security note', async ({ e2e }, suffix) => {
  seedReviewedRun(e2e, suffix, []);
});

// a note plus a blocking finding (critical/high, high confidence, a concrete exploit): the blocker is
// not a "Security note" and must not be listed among them
Given('the demo project has a finished run {string} whose last code review left a {string} security note {string} on {string} and a blocking {string} finding {string} on {string}', async ({ e2e }, suffix, severity, cwe, file, blockerSeverity, blockerCwe, blockerFile) => {
  seedReviewedRun(e2e, suffix, [
    securityFindingOf(severity, cwe, file),
    {
      cwe: blockerCwe,
      severity: blockerSeverity,
      confidence: 'high',
      exploit: `An unauthenticated request to ${blockerFile} reads every customer's rows (${blockerCwe}).`,
      file: blockerFile,
      line: 30,
      fix: 'Use a parameterized query.',
    },
  ]);
});

// ---- the run's summary --------------------------------------------------------------------------------

Then('the run\'s summary has a {string} section', async ({ e2e }, heading) => {
  const section = notesSection(e2e.window);
  await expect(section).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(section).toContainText(heading);
  await expect(section.getByTestId('security-note').first()).toBeVisible();
});

Then('the run\'s summary has no {string} section', async ({ e2e }, heading) => {
  const page = e2e.window;
  // the run is open on its summary first, so the absence is not just a screen still loading
  await expect(visibleTestId(page, 'run-side-column')).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(visibleTestId(page, 'run-screen-id')).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(page.getByTestId('security-notes').filter({ visible: true })).toHaveCount(0);
  await expect(visibleTestId(page, 'run-side-column').getByText(heading, { exact: true })).toHaveCount(0);
});

Then('the security note {string} reads the severity {string} and the file {string}', async ({ e2e }, cwe, severity, file) => {
  const line = note(e2e.window, cwe);
  await expect(line).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(line).toContainText(new RegExp(`\\b${escapeRe(severity)}\\b`, 'i'));
  await expect(line).toContainText(file);
});

Then('the security notes do not list {string}', async ({ e2e }, cwe) => {
  const section = notesSection(e2e.window);
  await expect(section).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(section.getByTestId('security-note').filter({ hasText: new RegExp(`(^|\\W)${escapeRe(cwe)}(\\W|$)`) })).toHaveCount(0);
});

When('I send the security note {string} to the Security tab', async ({ e2e }, cwe) => {
  const line = note(e2e.window, cwe);
  await expect(line).toBeVisible({ timeout: LOAD_TIMEOUT });
  await line.getByTestId('security-note-send').click();
});

Then('the security note {string} says it was sent to the Security tab', async ({ e2e }, cwe) => {
  const line = note(e2e.window, cwe);
  await expect(line).toHaveAttribute('data-sent', 'true', { timeout: LOAD_TIMEOUT });
  // one click: it cannot be sent twice
  const send = line.getByTestId('security-note-send');
  if (await send.count()) await expect(send).toBeDisabled();
});

// ---- the Security tab ---------------------------------------------------------------------------------

Then('the Security tab lists the finding {string} in {string} from the review', async ({ e2e }, cwe, file) => {
  const found = securityFinding(e2e.window, cwe);
  await expect(found).toHaveCount(1, { timeout: LOAD_TIMEOUT });
  await expect(found).toBeVisible();
  await expect(found).toContainText(file);
  await expect(found.getByTestId('security-finding-source')).toContainText(/review/i);
});
