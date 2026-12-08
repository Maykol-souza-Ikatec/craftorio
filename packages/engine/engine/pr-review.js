// @ts-check
// #421: the review of a pull request a person opened (not a factory run), with the same reviewers as the runs (the
// code reviewer, and the UI Reviewer against the linked issue's design frames when screens changed). Pure rules, no
// I/O: the service's pr-review area (service/areas/pr-review.js) polls the PRs, starts workflows/pr-review.yaml and
// posts the result through these payloads. Never a merge.
//   PR_REVIEW_DEFAULTS, DEFAULT_THRESHOLD     a project's pr_review defaults: { threshold: 80, budget_usd: 2 }
//   reviewStarts({ settings, pulls, memory })  → { starts: [{ number, url, head }], memory }: one review per new head
//       commit of a person's open PR on a project with the option on, never per poll; memory is plain JSON
//       ({ [url]: last reviewed head }), kept by the caller.
//   reviewEvent({ score, threshold })          → 'approve' | 'request_changes' (the owner's threshold)
//   REVIEW_EVENTS                               a verdict → GitHub's review event (APPROVE / REQUEST_CHANGES / COMMENT)
//   uiFilesChanged(files, folders?)             whether a change touches a screen or a stylesheet (never its tests;
//       the project's ui_folders decide when it has some)
//   reviewPlan({ files, issueBody, folders? })  → { ui, mockups }: the UI Reviewer runs, with the issue's frames
//   templateFindings({ body, files, folders? }) → [{ check: linked_issue | tests | screenshots, message }]
//   bodyNotesOffDiff(notes, inDiff) / allNotesInBody(notes)  notes whose line the diff does not show (or all of them)
//       moved to the review's body, their line kept as `at`
//   reviewBody({ score, threshold, summary, findings, notes })  the review's text (score, notes without a line)
//   githubReviewPayload({ head, score, threshold, summary, notes, findings })  → the body of POST .../reviews
//   gitlabReviewPayload({ head, base, start, score, threshold, summary, notes, findings })  → { approve, note,
//       discussions }: GitLab has no "request changes", so below the threshold the MR is not approved.

'use strict';

const { STYLE_FILE, uiFiles } = require('@craftorio/shared/ui-files');
const { issueMockups } = require('./ui-review-checks');
const { testMatcher } = require('./test-paths');
const { referencedIssues } = require('@craftorio/shared/issue-refs');

// the defaults of a project's pr_review (project-manifest.js parsePrReview): approve at 80, at most $2 per review
const PR_REVIEW_DEFAULTS = Object.freeze({ threshold: 80, budget_usd: 2 });
const DEFAULT_THRESHOLD = PR_REVIEW_DEFAULTS.threshold;
// a review's verdict → GitHub's review event (the PRs screen's review actions too: areas/pulls.js)
const REVIEW_EVENTS = Object.freeze({ approve: 'APPROVE', request_changes: 'REQUEST_CHANGES', comment: 'COMMENT' });

/** @typedef {{ file?: string, line?: number | string, at?: number, severity?: string, description?: string, message?: string }} Note */
/** @typedef {{ check: string, message: string }} Finding */
/** @type {(v: any) => any[]} a value or a list as a list (null: empty) */
const asList = (v) => /** @type {any[]} */ ([]).concat(v ?? []);

// the lists' states (run-pr.js PR_STATES): every one but merged and closed is an open PR; a draft waits for its author
const isOpen = (p) => !['closed', 'merged', 'draft'].includes(String(p.state || 'open').toLowerCase()) && !p.draft;
const keyOf = (p) => String(p.url || p.number);

// #421: a person's open PR (no factory run, no bot) gets one review per head commit it has not been reviewed at
function reviewStarts({ settings, pulls, memory }) {
  const next = { ...(memory && typeof memory === 'object' ? memory : {}) };
  const starts = [];
  if (!settings?.enabled) return { starts, memory: next };
  for (const p of asList(pulls ?? [])) {
    if (!p || p.runId || p.bot || !isOpen(p) || !p.headSha) continue;
    const key = keyOf(p);
    if (next[key] === p.headSha) continue;
    next[key] = p.headSha;
    starts.push({ number: p.number, url: p.url, head: p.headSha });
  }
  return { starts, memory: next };
}

function reviewEvent({ score, threshold }) {
  const bar = Number.isFinite(Number(threshold)) ? Number(threshold) : DEFAULT_THRESHOLD;
  return Number(score) >= bar ? 'approve' : 'request_changes';
}

// a UI folder by its place when the project names none: a screen's views/ folder, the UI kit, a front, an app's renderer
const UI_PLACE = /(?:^|\/)views\/|^(?:packages\/ui-kit|fronts\/[^/]+|apps\/[^/]+\/renderer)\//;

// a change's screens and stylesheets, never its tests (testMatcher); `folders`: the project's ui_folders, which then
// decide alone (shared/ui-files.js uiFiles), else a page or a stylesheet by its extension or a script in a UI place
function uiFilesChanged(files, folders = []) {
  const isTest = testMatcher();
  const list = asList(files ?? []).map((f) => String(f || '').replace(/\\/g, '/')).filter((f) => f && !isTest(f));
  if (asList(folders).some((d) => String(d ?? '').trim())) return uiFiles(list, folders).length > 0;
  return list.some((f) => uiFiles([f], []).length > 0 || STYLE_FILE.test(f) || (UI_PLACE.test(f) && /\.(js|ts|mjs)$/i.test(f)));
}

/** @param {{ files: string[], issueBody?: string, folders?: string[] }} change */
function reviewPlan({ files, issueBody, folders = [] }) {
  const ui = uiFilesChanged(files, folders);
  return { ui, mockups: ui ? issueMockups(issueBody) : [] };
}

const IMAGE = /!\[[^\]]*\]\([^)\s]+[^)]*\)|<img\b/i;

// #421: the PR template's checks: a linked issue, a changed test, and screenshots when a screen changed
function templateFindings({ body, files, folders = [] }) {
  const text = String(body || '');
  const list = asList(files ?? []);
  const findings = [];
  // a closing keyword ("Closes #12") or a bare "#12" anywhere in the description
  if (!referencedIssues({ title: text, body: text }).length) {
    findings.push({ check: 'linked_issue', message: 'The description links no issue: add "Closes #<number>".' });
  }
  const isTest = testMatcher();
  if (!list.some((f) => isTest(f))) {
    findings.push({ check: 'tests', message: 'No test file changed: add or update the tests that cover the change.' });
  }
  if (uiFilesChanged(list, folders) && !IMAGE.test(text)) {
    findings.push({ check: 'screenshots', message: 'Screens changed but the description has no screenshot: add one per changed screen.' });
  }
  return findings;
}

const noteText = (n) => `${n.severity ? `**${n.severity}**: ` : ''}${n.description || n.message || ''}`.trim();
const hasLine = (n) => n && n.file && Number.isInteger(Number(n.line)) && Number(n.line) > 0;
// where a note in the body points: its file, and the line it had when it could not be a line comment (`at`)
const noteWhere = (n) => (n.file ? `\`${n.file}${n.at ? `:${n.at}` : ''}\`: ` : '');

// #421: notes off the diff (inDiff(note) false: a line the platform refuses a comment on, the whole GitHub review
// with it) leave their line for the body, keeping it as `at`; inDiff null: every note stays as it is
/** @param {Note[]} notes @param {((n: Note) => boolean) | null} inDiff */
function bodyNotesOffDiff(notes, inDiff) {
  return asList(notes ?? []).filter(Boolean).map((n) => (hasLine(n) && inDiff && !inDiff(n) ? { ...n, line: undefined, at: Number(n.line) } : n));
}

// every note in the body (a review posted again as a plain comment)
/** @param {Note[]} notes */
const allNotesInBody = (notes) => bodyNotesOffDiff(notes, () => false);

/** @param {{ score: number, threshold: number, summary?: string, findings?: Finding[], notes?: Note[] }} review */
function reviewBody({ score, threshold, summary, findings, notes }) {
  const verdict = reviewEvent({ score, threshold }) === 'approve' ? 'approved' : 'changes requested';
  const lines = [`**Craftorio review**: score ${score} / threshold ${threshold} (${verdict})`];
  if (summary) lines.push('', String(summary));
  const loose = asList(notes ?? []).filter((n) => n && !hasLine(n));
  if (loose.length) lines.push('', ...loose.map((n) => `- ${noteWhere(n)}${noteText(n)}`));
  const template = asList(findings ?? []);
  if (template.length) lines.push('', 'PR template:', ...template.map((f) => `- ${f.message}`));
  return lines.join('\n');
}

/** @param {{ head: string, score: number, threshold: number, summary?: string, findings?: Finding[], notes?: Note[] }} review */
function githubReviewPayload({ head, score, threshold, summary, notes, findings }) {
  return {
    commit_id: head,
    event: REVIEW_EVENTS[reviewEvent({ score, threshold })],
    body: reviewBody({ score, threshold, summary, findings, notes }),
    comments: asList(notes ?? []).filter(hasLine).map((n) => ({ path: n.file, line: Number(n.line), side: 'RIGHT', body: noteText(n) })),
  };
}

/** @param {{ head: string, base?: string, start?: string, score: number, threshold: number, summary?: string, findings?: Finding[], notes?: Note[] }} review */
function gitlabReviewPayload({ head, base, start, score, threshold, summary, notes, findings }) {
  return {
    approve: reviewEvent({ score, threshold }) === 'approve',
    note: reviewBody({ score, threshold, summary, findings, notes }),
    discussions: asList(notes ?? []).filter(hasLine).map((n) => ({
      body: noteText(n),
      position: { position_type: 'text', new_path: n.file, new_line: Number(n.line), head_sha: head, base_sha: base, start_sha: start },
    })),
  };
}

module.exports = {
  allNotesInBody,
  bodyNotesOffDiff,
  DEFAULT_THRESHOLD,
  githubReviewPayload,
  gitlabReviewPayload,
  PR_REVIEW_DEFAULTS,
  REVIEW_EVENTS,
  reviewBody,
  reviewEvent,
  reviewPlan,
  reviewStarts,
  templateFindings,
  uiFilesChanged,
};
