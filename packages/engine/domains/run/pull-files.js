// @ts-check
// #227: a pull request's Files changed and Commits for the PRs screen, read from the platform (gh's REST API, never
// the run's worktree), pulls:detail's contract (service/channels/pulls.js):
// - files: [{ path, status: added | modified | removed | renamed, additions, deletions, fixRound, viewed }] from
//   `gh api repos/<owner>/<repo>/pulls/<n>/files`, page by page (100 a page, up to GitHub's 3000 files); GitHub's other
//   statuses (changed, copied, unchanged) read as modified. fixRound: the latest fix round (pr.fix fixed, with a
//   commit) whose commit touched the file, null for the others and for a PR no run opened;
// - diffs: { [path]: { commit, hunks: [{ header, lines: [{ kind: context | add | del, old, new, text }] }] } }, each
//   file's patch numbered on both sides by packages/shared/unified-patch.js (the parser the ui-kit's
//   diff-viewer-model.js parsePatch shares, an empty line inside a hunk included). A large file (patch over LARGE_LINES lines) or one
//   without a patch (binary, a pure rename, a diff GitHub omits) stays out of the detail's diffs and loads alone
//   (readPullFiles with its path);
// - commits: [{ sha (7 chars), message, author, at, ci: passed | failed | running | unknown }] from gh pr view's
//   commits (commitEntry, shared with pull-detail.js's timeline), ci from `gh api …/commits/<sha>/check-runs`
//   (github.checkBucket), or the commit's combined /status when it has no check run. A commit with neither (no
//   statuses: GitHub then answers state pending) is passed; a failed read is unknown (logged);
// - sinceReview: { commits, files } after the owner's (gh api user) latest review of the PR, null when they never
//   reviewed it (or the login cannot be read);
// - changesError: why the PR's files cannot be read (logged), only then; the commits and sinceReview still answer;
// - viewed: the owner's marks kept per PR (run-pr.js urlKey) and file in <workspace>/pulls/viewed.json.
// Every commit is read once per call (a cache), shared by fixRound, sinceReview and the per-commit files; at most
// GH_CONCURRENCY gh processes run at a time per call (a PR of 50 commits reads its CI 6 by 6).
// #230 GitLab: the same contract from glab (./pull-gitlab.js: the MR's diffs, each commit's pipeline and diff, shaped
// as GitHub's files); sinceReview is null (GitLab's approvals have no per-commit history).
// #421: readPullFileList, the PR's files as the platform gives them (the PR review's changed files and diff lines).

const fs = require('fs');
const github = require('@craftorio/shared/platforms/github');
const gitlab = require('@craftorio/shared/platforms/gitlab');
const { findPlatform, resolvePlatform } = require('@craftorio/shared/platforms');
const { readPages } = require('./paged');
const pullGitlab = require('./pull-gitlab');
const { parsePatch } = require('@craftorio/shared/unified-patch.js');
const { writeJsonSafe } = require('../workspace/state-file');
const { urlKey } = require('./run-pr');

const COMMIT_CI = ['failed', 'passed', 'running', 'unknown'];
const DIFF_KINDS = ['add', 'context', 'del'];
const FILE_STATUSES = ['added', 'modified', 'removed', 'renamed'];
const GH_CONCURRENCY = 6;
const LARGE_LINES = 1000;
const NO_FILES = Object.freeze({ files: [], diffs: {}, commits: [], sinceReview: null });
const list = (v) => (Array.isArray(v) ? v : []);
const sha7 = (s) => String(s || '').slice(0, 7);
const ms = (s) => { const t = Date.parse(s); return Number.isNaN(t) ? null : t; };
const warn = (what, e) => console.warn(`pull files: ${what}: ${String(e?.message || e || '').trim()}`);

// one commit of gh pr view → { sha (7 chars), message, author, at ('' without a date) }: the Commits tab, the timeline
// (pull-detail.js pullEvents) and sinceReview read a commit the same way
/** @param {any} c @param {(login: any) => string} [actorOf] */
function commitEntry(c, actorOf = (login) => String(login || '')) {
  const who = c?.authors?.[0];
  return { sha: sha7(c?.oid), message: String(c?.messageHeadline || ''), author: actorOf(who?.login || who?.name), at: String(c?.committedDate || c?.authoredDate || '') };
}

const KINDS = { ' ': 'context', '+': 'add', '-': 'del' };

// one file's unified patch → its hunks (the diff viewer's parser, shared), each line numbered on the old and new
// side (null on the side it lacks)
/** @param {string | null | undefined} patch @returns {{ header: string, lines: { kind: string, old: number | null, new: number | null, text: string }[] }[]} */
function hunksOf(patch) {
  return parsePatch(patch).hunks.map((h) => ({
    header: h.header,
    lines: h.lines.map((l) => ({ kind: /** @type {Record<string, string>} */ (KINDS)[l.type], old: l.oldNo, new: l.newNo, text: l.text })),
  }));
}

const patchLines = (patch) => (patch ? String(patch).split('\n').length : 0);
const statusOf = (s) => (FILE_STATUSES.includes(s) ? s : 'modified');

// GitHub's REST files → { files, diffs }; `only`: the one path whose diff is wanted (even a large one)
/**
 * @param {any} raw
 * @param {{ commit: string, viewed: Set<string>, rounds: Map<string, number>, only?: string | null }} opts
 */
function filesAndDiffs(raw, { commit, viewed, rounds, only = null }) {
  const files = list(raw).filter((f) => f?.filename).map((f) => ({
    path: String(f.filename),
    status: statusOf(f.status),
    additions: Number(f.additions) || 0,
    deletions: Number(f.deletions) || 0,
    fixRound: rounds.get(String(f.filename)) ?? null,
    viewed: viewed.has(String(f.filename)),
  }));
  const diffs = {};
  for (const f of list(raw)) {
    if (!f?.filename || !f.patch) continue;
    if (only != null ? f.filename !== only : patchLines(f.patch) > LARGE_LINES) continue;
    diffs[f.filename] = { commit, hunks: hunksOf(f.patch) };
  }
  return { files, diffs };
}

// at most `limit` calls of `fn` running at once, the others queued in order (machine/pool.js maps a known list; here
// three readers share one budget of gh processes)
function limited(fn, limit) {
  let running = 0;
  const queue = [];
  const next = () => {
    if (running >= limit || !queue.length) return;
    running++;
    const { args, resolve, reject } = queue.shift();
    Promise.resolve().then(() => fn(...args)).then(resolve, reject).finally(() => { running--; next(); });
  };
  return (...args) => new Promise((resolve, reject) => { queue.push({ args, resolve, reject }); next(); });
}

// the platform's reads of one PR, each commit read once, GH_CONCURRENCY at a time (#230: glab's on GitLab); null on
// a platform without them
function platformOf(t, reader) {
  const p = findPlatform(t?.platform);
  if (p?.id === gitlab.id) return pullGitlab.filesApi(t, limited(reader, GH_CONCURRENCY));
  if (p?.id !== github.id) return null;
  const base = `repos/${t.repo}`;
  const gh = limited(reader, GH_CONCURRENCY);
  const get = (route) => gh(github.cli, ['api', ...github.apiHostArgs({ host: t.host }), route]);
  const commits = new Map();
  const commit = (sha) => {
    if (!commits.has(sha)) commits.set(sha, get(`${base}/commits/${sha}`).catch((e) => { warn(`commit ${sha}`, e); return null; }));
    return commits.get(sha);
  };
  const filesOf = async (sha) => list((await commit(sha))?.files);
  // a commit's CI: its check runs, else its combined status when it has statuses; none at all is passed
  async function ci(sha) {
    try {
      let buckets = list((await get(`${base}/commits/${sha}/check-runs`))?.check_runs).map(github.checkBucket);
      if (!buckets.length) {
        const status = await get(`${base}/commits/${sha}/status`);
        const any = list(status?.statuses).length > 0 || Number(status?.total_count) > 0;
        buckets = any && status?.state ? [github.checkBucket({ state: status.state })] : [];
      }
      return buckets.includes('fail') ? 'failed' : buckets.includes('pending') ? 'running' : 'passed';
    } catch (e) {
      warn(`the CI of ${sha}`, e);
      return 'unknown';
    }
  }
  async function owner() {
    const c = github.userCommand();
    try { return github.parseUser(await gh(c.cli, c.args)) || null; } catch { return null; }
  }
  // the PR's files, page by page until a page is not full (paged.js)
  const pullFiles = () => readPages(get, `${base}/pulls/${t.id}/files`);
  return { pullFiles, commit, filesOf, ci, owner };
}

// fix rounds (pull-detail.js fixesOf's rounds) → { path → the latest round whose commit touched it }
async function roundsByPath(api, rounds) {
  const fixed = list(rounds).filter((f) => f.status === 'fixed' && f.commit);
  const touched = await Promise.all(fixed.map((f) => api.filesOf(String(f.commit))));
  const out = new Map();
  fixed.forEach((f, i) => { for (const file of touched[i]) if (file?.filename) out.set(String(file.filename), Number(f.round)); });
  return out;
}

// the PR's commits (gh pr view's, oldest first) → the contract's, with their CI
async function commitsOf(api, raw, actorOf) {
  const all = list(raw.commits).filter((c) => c?.oid);
  const cis = await Promise.all(all.map((c) => api.ci(String(c.oid))));
  return all.map((c, i) => ({ ...commitEntry(c, actorOf), ci: cis[i] }));
}

// the commits after the owner's latest review, and the files they touched; null when the owner never reviewed
async function sinceReviewOf(api, raw) {
  const me = await api.owner();
  if (!me) return null;
  const mine = list(raw.reviews).filter((r) => r?.author?.login === me && ms(r.submittedAt) != null);
  if (!mine.length) return null;
  const last = Math.max(...mine.map((r) => /** @type {number} */ (ms(r.submittedAt))));
  const after = list(raw.commits).filter((c) => c?.oid && (ms(commitEntry(c).at) ?? 0) > last);
  const touched = await Promise.all(after.map((c) => api.filesOf(String(c.oid))));
  const files = [...new Set(touched.flat().map((f) => f?.filename).filter(Boolean).map(String))];
  return { commits: after.map((c) => sha7(c.oid)), files };
}

/**
 * The detail's files, diffs, commits and sinceReview of the PR `t` (parseTarget's), gh pr view's `raw` (its commits and
 * reviews). A failed read of the files answers no files with changesError (`readError`'s words), the commits and
 * sinceReview still read; the rest of the detail always shows.
 * @param {any} t
 * @param {any} raw
 * @param {{ reader: (cli: string, args: string[]) => Promise<any>, rounds?: any[], viewed?: Set<string>, actorOf: (login: any) => string, readError?: (e: any) => string }} opts
 */
async function readPullChanges(t, raw, { reader, rounds = [], viewed = new Set(), actorOf, readError = (e) => String(e?.message || e) }) {
  const api = platformOf(t, reader);
  if (!api) return { ...NO_FILES };
  const head = sha7(raw.headRefOid || list(raw.commits).filter((c) => c?.oid).pop()?.oid);
  const files = (async () => {
    try {
      const [pr, byPath] = await Promise.all([api.pullFiles(), roundsByPath(api, rounds)]);
      return filesAndDiffs(pr, { commit: head, viewed, rounds: byPath });
    } catch (e) {
      warn(`the files of ${t.repo}#${t.id}`, e);
      return { files: [], diffs: {}, changesError: readError(e) };
    }
  })();
  const [changes, commits, sinceReview] = await Promise.all([
    files,
    commitsOf(api, raw, actorOf).catch((e) => { warn(`the commits of ${t.repo}#${t.id}`, e); return []; }),
    sinceReviewOf(api, raw).catch((e) => { warn(`since the review of ${t.repo}#${t.id}`, e); return null; }),
  ]);
  return { ...changes, commits, sinceReview };
}

/**
 * pulls:files: one commit's files and diffs (`commit`), or one file's whole diff (`path`, even a large one) → { files,
 * diffs }, or { error } when the platform cannot read the PR.
 * The reads may reject (the caller words the error).
 * @param {{ t: any, commit?: string | null, path?: string | null }} where
 * @param {{ reader: (cli: string, args: string[]) => Promise<any>, rounds?: any[], viewed?: Set<string> }} opts
 */
async function readPullFiles({ t, commit = null, path = null }, { reader, rounds = [], viewed = new Set() }) {
  const api = platformOf(t, reader);
  if (!api) return { files: [], diffs: {} };
  const byPath = await roundsByPath(api, rounds);
  if (commit) {
    const c = await api.commit(String(commit));
    if (!c) throw new Error(`The commit ${commit} was not found (Not Found).`);
    return filesAndDiffs(c.files, { commit: sha7(c.sha || commit), viewed, rounds: byPath, only: path });
  }
  // the PR's head commit names its diffs (and the read refuses a PR the platform cannot read)
  const view = resolvePlatform(t.platform).requestViewCommand(t, 'commits');
  const raw = (await reader(view.cli, view.args)) || {};
  // GitLab's MR names its head (sha); gh's commits end with it
  const head = sha7(raw.sha || list(raw.commits).filter((c) => c?.oid).pop()?.oid);
  const pr = await api.pullFiles();
  return filesAndDiffs(pr, { commit: head, viewed, rounds: byPath, only: path });
}

/**
 * #421: the PR's files as the platform gives them (GitHub's shape, GitLab's MR diffs shaped alike: filename,
 * previous_filename, patch), [] on a platform without them. The read may reject (the caller decides).
 * @param {{ t: any }} where
 * @param {{ reader: (cli: string, args: string[]) => Promise<any> }} opts
 */
async function readPullFileList({ t }, { reader }) {
  const api = platformOf(t, reader);
  return api ? list(await api.pullFiles()) : [];
}

// ---- the owner's viewed marks: { [urlKey]: [path] } in <workspace>/pulls/viewed.json
function readMarks(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  } catch { return {}; }
}

/** The paths of the PR `url` the owner marked viewed. @param {string} file @param {string} url */
function readViewed(file, url) {
  return new Set(list(readMarks(file)[urlKey(url)]).map(String));
}

/** Marks (on) or clears a file of the PR `url`. @param {string} file @param {string} url @param {string} filePath @param {boolean} on */
function setViewed(file, url, filePath, on) {
  const marks = readMarks(file);
  const key = urlKey(url);
  const paths = new Set(list(marks[key]).map(String));
  if (on) paths.add(String(filePath));
  else paths.delete(String(filePath));
  if (paths.size) marks[key] = [...paths].sort();
  else delete marks[key];
  writeJsonSafe(file, marks);
  return !!on;
}

module.exports = {
  COMMIT_CI,
  commitEntry,
  DIFF_KINDS,
  FILE_STATUSES,
  hunksOf,
  LARGE_LINES,
  readPullChanges,
  readPullFileList,
  readPullFiles,
  readViewed,
  setViewed,
};
