// @ts-check
// #279: Conventional Commits for the commits a run makes, `type(scope)!: subject (#n)`. A small parser and
// builder (no dependency), the type and scope an issue's labels give, the project's own convention, and the
// guard the feature workflow's commit_check step runs on the run's commits (run/commit-check-step.js).
//   parseCommitMessage(message)   → null when the subject line does not parse, else
//                                   { type, scope, breaking, subject, issues, body, footers: [{ token, value }] }
//   buildCommitMessage({ type, scope, breaking, subject, issues, body, footers, convention }) → the message;
//                                   `breaking` as text adds `!` and a `BREAKING CHANGE: <text>` footer;
//                                   convention 'free' (the project keeps its own) → `subject (#n)` only
//   commitType({ labels, workflow }) → the issue's `type:*` label first (#277), else the workflow's kind
//   commitScope(labels)           → the `area:*` label's value (spaces → '-'), or null
//   commitPrefix({ issues, workflow, breaking }) → 'type(scope)' for the run's issues (ctx.commit_prefix in the
//                                   prompts), with `!` when `breaking` or an issue is breaking (#288)
//   breakingRun({ inputs, issues }) → #288: the run's input `breaking` or a breaking issue (ctx.breaking)
//   commitConvention(dir)         → 'free' when .craftorio/project.yaml says `commit_convention: free`, else
//                                   'conventional' (a commitlint config keeps it)
//   checkCommitMessages(messages, { convention }) → { status: 'pass'|'fail', findings } (each finding names the
//                                   offending subject and the expected form)
//   checkRunCommits({ dir, base, range, convention }) → the same for the run's commits in dir (merges left out):
//                                   `range` (git log arguments, the secret scan's rule) or base..HEAD
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const { isBreakingIssue } = require('@craftorio/shared/issue-types');
const { projectFiles } = require('@craftorio/shared/project-dir');
const { labelValue, names } = require('./issue-labels');
const { git } = require('./worktree');

const TYPES = ['build', 'chore', 'ci', 'docs', 'feat', 'fix', 'perf', 'refactor', 'revert', 'style', 'test'];
const HEADER = new RegExp(`^(${TYPES.join('|')})(\\(([^()\\s]+)\\))?(!)?: (\\S.*)$`);
const ISSUES_SUFFIX = /\(\s*(#\d+(?:\s*,\s*#\d+)*)\s*\)\s*$/;
const FOOTER = /^(BREAKING CHANGE|[\w-]+): (.*)$/;
const ISSUE_FOOTER = /^([\w-]+) (#\d+.*)$/;
const EXPECTED = 'type(scope)!: subject (#n)';

// the issue's `type:*` label → the commit type
const TYPE_OF_LABEL = {
  bug: 'fix',
  build: 'build',
  chore: 'chore',
  ci: 'ci',
  doc: 'docs',
  docs: 'docs',
  documentation: 'docs',
  enhancement: 'feat',
  feat: 'feat',
  feature: 'feat',
  fix: 'fix',
  perf: 'perf',
  performance: 'perf',
  refactor: 'refactor',
  revert: 'revert',
  security: 'fix',
  style: 'style',
  test: 'test',
  tests: 'test',
};
// the workflow's kind → the commit type (an issue without a type:* label)
const TYPE_OF_WORKFLOW = {
  docs: 'docs',
  feature: 'feat',
  fix: 'fix',
  refactor: 'refactor',
  security: 'fix',
  'test-backfill': 'test',
  'write-doc': 'docs',
};

const footerOf = (line) => {
  const m = FOOTER.exec(line) || ISSUE_FOOTER.exec(line);
  return m ? { token: m[1], value: m[2].trim() } : null;
};

/** @param {string} message */
function parseCommitMessage(message) {
  const text = String(message ?? '').replace(/\r\n?/g, '\n').replace(/\s+$/, '');
  const [first, ...rest] = text.split('\n');
  const m = HEADER.exec(first || '');
  if (!m) return null;
  const subject = m[5].trim();
  const suffix = ISSUES_SUFFIX.exec(subject);
  const issues = suffix ? suffix[1].split(',').map((s) => Number(s.trim().slice(1))) : [];
  const paragraphs = rest.join('\n').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const last = paragraphs.length ? paragraphs[paragraphs.length - 1].split('\n') : [];
  const footerLines = last.length && last.every((l) => footerOf(l)) ? last : [];
  const footers = footerLines.map((l) => /** @type {{ token: string, value: string }} */ (footerOf(l)));
  const body = (footerLines.length ? paragraphs.slice(0, -1) : paragraphs).join('\n\n');
  const breaking = !!m[4] || footers.some((f) => f.token === 'BREAKING CHANGE');
  return { type: m[1], scope: m[3] || null, breaking, subject, issues, body, footers };
}

/**
 * @param {{ type?: string, scope?: string|null, breaking?: boolean|string, subject: string, issues?: number[],
 *   body?: string, footers?: { token: string, value: string }[], convention?: string }} parts
 */
function buildCommitMessage({ type = 'chore', scope = null, breaking = false, subject, issues = [], body = '', footers = [], convention = 'conventional' }) {
  const refs = (issues || []).length ? ` (${issues.map((n) => `#${n}`).join(', ')})` : '';
  const text = `${String(subject || '').trim()}${refs}`;
  const header = convention === 'free' ? text : `${type}${scope ? `(${scope})` : ''}${breaking ? '!' : ''}: ${text}`;
  const allFooters = [
    ...(convention !== 'free' && typeof breaking === 'string' && breaking.trim() ? [{ token: 'BREAKING CHANGE', value: breaking.trim() }] : []),
    ...(footers || []),
  ];
  const footerText = allFooters.map((f) => (f.token === 'BREAKING CHANGE' || !/^#/.test(f.value) ? `${f.token}: ${f.value}` : `${f.token} ${f.value}`)).join('\n');
  return [header, String(body || '').trim(), footerText].filter(Boolean).join('\n\n');
}

/** @param {{ labels?: any[]|null, workflow?: string|null }} input */
function commitType({ labels, workflow } = {}) {
  const fromLabel = labelValue(names({ labels: labels || [] }), 'type:');
  if (fromLabel && TYPE_OF_LABEL[fromLabel]) return TYPE_OF_LABEL[fromLabel];
  return TYPE_OF_WORKFLOW[String(workflow || '').toLowerCase()] || 'chore';
}

// the `area:*` value as a scope the header reads: no space nor parenthesis (`area:release notes` → release-notes)
/** @param {any[]|null|undefined} labels */
const commitScope = (labels) => labelValue(names({ labels: labels || [] }), 'area:')?.replace(/[()\s]+/g, '-').replace(/^-+|-+$/g, '') || null;

/**
 * The `type(scope)` a run's commits start with: the type of the first issue with a known `type:*` label, else the
 * workflow's; the scope of the first issue with an `area:*` label. Issues given as numbers or URLs carry no label.
 * #288: a `!` after it when the run is breaking (`breaking`) or one of its issues is.
 * @param {{ issues?: any[]|null, workflow?: string|null, breaking?: boolean }} input
 */
function commitPrefix({ issues, workflow, breaking = false } = {}) {
  const list = (issues || []).filter((i) => i && typeof i === 'object');
  const typed = list.find((i) => TYPE_OF_LABEL[labelValue(names(i), 'type:') || '']);
  const type = commitType({ labels: typed?.labels, workflow });
  const scope = list.map((i) => commitScope(i.labels)).find(Boolean);
  return `${type}${scope ? `(${scope})` : ''}${breaking || list.some(isBreakingIssue) ? '!' : ''}`;
}

/**
 * #288: whether a run carries a breaking change: its input `breaking` (true or 'true') or one of its issues
 * (labelled `breaking`, or titled `type!:`); the template context's `breaking`.
 * @param {{ inputs?: Record<string, any>|null, issues?: any[]|null }} input
 */
const breakingRun = ({ inputs, issues } = {}) => inputs?.breaking === true || String(inputs?.breaking) === 'true'
  || (issues || []).some((i) => i && typeof i === 'object' && isBreakingIssue(i));

/** @param {string} dir the project's checkout */
function commitConvention(dir) {
  for (const rel of projectFiles('project.yaml')) {
    const file = path.join(dir, ...rel.split('/'));
    if (!fs.existsSync(file)) continue;
    try {
      const doc = /** @type {{ commit_convention?: unknown }|null} */ (yaml.load(fs.readFileSync(file, 'utf8')));
      return String(doc?.commit_convention || '').trim().toLowerCase() === 'free' ? 'free' : 'conventional';
    } catch { return 'conventional'; }
  }
  return 'conventional';
}

/** @param {string[]} messages @param {{ convention?: string }} [options] */
function checkCommitMessages(messages, { convention = 'conventional' } = {}) {
  if (convention === 'free') return { status: 'pass', findings: [] };
  const findings = (messages || [])
    .filter((msg) => !parseCommitMessage(msg))
    .map((msg) => `"${String(msg).replace(/\r\n?/g, '\n').split('\n')[0]}" is not a Conventional Commit: write it as ${EXPECTED} (types: ${TYPES.join(', ')}).`);
  return { status: findings.length ? 'fail' : 'pass', findings };
}

/**
 * `range`: the run's own commits as git log arguments (secret-scan.js commitRange + rangeArgs, the rule the secret
 * scan uses), else `base..HEAD`.
 * @param {{ dir: string, base?: string, range?: string[], convention?: string }} input
 */
async function checkRunCommits({ dir, base = 'HEAD', range, convention }) {
  const log = await git(['log', '--no-merges', '--format=%B%x1e', ...(range?.length ? range : [`${base}..HEAD`])], dir);
  const messages = log.split('\x1e').map((m) => m.trim()).filter(Boolean);
  return checkCommitMessages(messages, { convention: convention || commitConvention(dir) });
}

module.exports = {
  breakingRun,
  buildCommitMessage,
  checkCommitMessages,
  checkRunCommits,
  commitConvention,
  commitPrefix,
  commitScope,
  commitType,
  EXPECTED,
  parseCommitMessage,
  TYPES,
};
