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
//   uiFilesChanged(files)                       whether a change touches a screen or a stylesheet
//   reviewPlan({ files, issueBody })            → { ui, mockups }: the UI Reviewer runs, with the issue's frames
//   templateFindings({ body, files })           → [{ check: linked_issue | tests | screenshots, message }]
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

/** @typedef {{ file?: string, line?: number | string, severity?: string, description?: string, message?: string }} Note */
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

// a UI folder by its place: a screen's views/ folder, the UI kit, a front, an app's renderer
const UI_PLACE = /(?:^|\/)views\/|^(?:packages\/ui-kit|fronts\/[^/]+|apps\/[^/]+\/renderer)\//;

function uiFilesChanged(files) {
  const list = asList(files ?? []).map((f) => String(f || '').replace(/\\/g, '/'));
  return list.some((f) => uiFiles([f], []).length > 0 || STYLE_FILE.test(f) || (UI_PLACE.test(f) && /\.(js|ts|mjs)$/i.test(f)));
}

function reviewPlan({ files, issueBody }) {
  const ui = uiFilesChanged(files);
  return { ui, mockups: ui ? issueMockups(issueBody) : [] };
}

const IMAGE = /!\[[^\]]*\]\([^)\s]+[^)]*\)|<img\b/i;

// #421: the PR template's checks: a linked issue, a changed test, and screenshots when a screen changed
function templateFindings({ body, files }) {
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
  if (uiFilesChanged(list) && !IMAGE.test(text)) {
    findings.push({ check: 'screenshots', message: 'Screens changed but the description has no screenshot: add one per changed screen.' });
  }
  return findings;
}

const noteText = (n) => `${n.severity ? `**${n.severity}**: ` : ''}${n.description || n.message || ''}`.trim();
const hasLine = (n) => n && n.file && Number.isInteger(Number(n.line)) && Number(n.line) > 0;

/** @param {{ score: number, threshold: number, summary?: string, findings?: Finding[], notes?: Note[] }} review */
function reviewBody({ score, threshold, summary, findings, notes }) {
  const verdict = reviewEvent({ score, threshold }) === 'approve' ? 'approved' : 'changes requested';
  const lines = [`**Craftorio review**: score ${score} / threshold ${threshold} (${verdict})`];
  if (summary) lines.push('', String(summary));
  const loose = asList(notes ?? []).filter((n) => n && !hasLine(n));
  if (loose.length) lines.push('', ...loose.map((n) => `- ${n.file ? `\`${n.file}\`: ` : ''}${noteText(n)}`));
  const template = asList(findings ?? []);
  if (template.length) lines.push('', 'PR template:', ...template.map((f) => `- ${f.message}`));
  return lines.join('\n');
}

/** @param {{ head: string, score: number, threshold: number, summary?: string, findings?: Finding[], notes?: Note[] }} review */
function githubReviewPayload({ head, score, threshold, summary, notes, findings }) {
  return {
    commit_id: head,
    event: reviewEvent({ score, threshold }) === 'approve' ? 'APPROVE' : 'REQUEST_CHANGES',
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
  DEFAULT_THRESHOLD,
  githubReviewPayload,
  gitlabReviewPayload,
  PR_REVIEW_DEFAULTS,
  reviewBody,
  reviewEvent,
  reviewPlan,
  reviewStarts,
  templateFindings,
  uiFilesChanged,
};
