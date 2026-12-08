// @ts-check
// #230: the MRs screen's detail on GitLab: one merge request's reads through `glab api` (the adapter's
// projectApiCommand), shaped as the GitHub answers pull-detail.js and pull-files.js already read, so one code path
// draws both platforms:
// - changeOf: one of GitLab's diffs (new_path, new_file / deleted_file / renamed_file, the diff text: hunks only) →
//   GitHub's REST file { filename, status, additions, deletions, patch }; +/- counted from the diff's lines (GitLab's
//   diffs give no counts);
// - filesApi: pull-files.js platformOf's twin { pullFiles, commit, filesOf, ci, owner }: the MR's diffs page by page,
//   a commit (its last pipeline: the commit's CI) and its own diff, each read once per call. owner is null: GitLab's
//   approvals have no per-commit history, so sinceReview stays null (said, not guessed);
// - readMrExtras: the MR's commits (GitLab answers newest first: turned oldest first), its people's general notes, its
//   approvals and reviewers, its resolvable discussions (diff notes) → gh pr view's commits / comments / reviews /
//   latestReviews / headRefOid and the GraphQL review threads ({ id, isResolved, path, line, comments.nodes }). A
//   system note ("added 1 commit") is never a comment. A failed read leaves its part empty (logged). The commits and
//   discussions are read page by page (paged.js): each system note is a discussion of its own on GitLab.

const gitlab = require('@craftorio/shared/platforms/gitlab');
const { parsePatch } = require('@craftorio/shared/unified-patch.js');
const { readPages } = require('./paged');

const list = (v) => (Array.isArray(v) ? v : []);
const warn = (what, e) => console.warn(`pull gitlab: ${what}: ${String(e?.message || e || '').trim()}`);

// a GitLab diff's flags → GitHub's file status
const statusOf = (c) => (c.new_file ? 'added' : c.deleted_file ? 'removed' : c.renamed_file ? 'renamed' : 'modified');

/** One of GitLab's diffs → GitHub's REST file shape. @param {any} c */
function changeOf(c) {
  const patch = String(c?.diff || '');
  let additions = 0;
  let deletions = 0;
  for (const h of parsePatch(patch).hunks) {
    for (const l of h.lines) {
      if (l.type === '+') additions++;
      else if (l.type === '-') deletions++;
    }
  }
  // a renamed file's old path as GitHub names it (a diff discussion's old_path: service/areas/pulls.js)
  const renamed = c?.renamed_file && c.old_path ? { previous_filename: String(c.old_path) } : {};
  return { filename: String(c?.new_path || c?.old_path || ''), status: statusOf(c || {}), additions, deletions, patch, ...renamed };
}

// a commit's last pipeline status → the Commits tab's ci (no pipeline: passed, as a GitHub commit without checks)
function commitCi(status) {
  const ci = gitlab.pullCi(String(status || '').toLowerCase()).status;
  return ci === 'failed' ? 'failed' : ['passed', 'none'].includes(ci) ? 'passed' : 'running';
}

/**
 * The reads of one MR's files and commits (`read(cli, args)`: the caller's limited reader).
 * @param {any} t parseTarget's { host, repo, id }
 * @param {(cli: string, args: string[]) => Promise<any>} read
 */
function filesApi(t, read) {
  const get = (route) => { const c = gitlab.projectApiCommand(t, route); return read(c.cli, c.args); };
  // every page of a list route (paged.js)
  const paged = (route) => readPages(get, route);
  const once = (cache, key, fn) => { if (!cache.has(key)) cache.set(key, fn()); return cache.get(key); };
  const infos = new Map();
  const diffs = new Map();
  const info = (sha) => once(infos, sha, () => get(`repository/commits/${sha}`).catch((e) => { warn(`commit ${sha}`, e); return null; }));
  const filesOf = (sha) => once(diffs, sha, () => paged(`repository/commits/${sha}/diff`).then((d) => d.map(changeOf), (e) => { warn(`the diff of ${sha}`, e); return []; }));
  // a commit → { sha, files } (null when GitLab does not know it)
  async function commit(sha) {
    const [c, files] = await Promise.all([info(sha), filesOf(sha)]);
    return c ? { sha: String(c.id || sha), files } : null;
  }
  async function ci(sha) {
    const c = await info(sha);
    return c ? commitCi(c.last_pipeline?.status ?? c.status) : 'unknown';
  }
  const pullFiles = async () => (await paged(`merge_requests/${t.id}/diffs`)).map(changeOf);
  const owner = async () => null;
  return { pullFiles, commit, filesOf, ci, owner };
}

// a discussion's notes written by people (never a system note)
const peopleNotes = (d) => list(d?.notes).filter((n) => n && !n.system);
const isThread = (d) => list(d?.notes).some((n) => n?.resolvable);

// a resolvable discussion → a GraphQL review thread node (path / line: its first note's position)
function threadOf(d) {
  const resolvable = list(d.notes).filter((n) => n?.resolvable);
  const place = gitlab.notePlace(resolvable[0]);
  return {
    id: String(d.id),
    isResolved: resolvable.every((n) => n.resolved === true),
    path: place.file,
    line: place.line,
    comments: { nodes: peopleNotes(d).map((n) => ({ id: String(n.id), author: { login: n.author?.username }, body: n.body, createdAt: n.created_at })) },
  };
}

// the approvals and the reviewers asking for changes → gh's latestReviews (one per login, an approval first)
function latestReviewsOf(approvals, reviewers) {
  const out = new Map();
  for (const a of list(approvals?.approved_by)) if (a?.user?.username) out.set(a.user.username, 'APPROVED');
  for (const r of list(reviewers)) {
    const login = r?.user?.username;
    if (!login || out.has(login)) continue;
    if (gitlab.asksForChanges(r)) out.set(login, 'CHANGES_REQUESTED');
    else if (r.state === 'approved') out.set(login, 'APPROVED');
  }
  return [...out].map(([login, state]) => ({ author: { login }, state }));
}

/**
 * The MR's commits, notes, approvals, reviewers and discussions → { raw: `raw` with gh pr view's fields, threads }.
 * @param {any} t
 * @param {any} raw glab mr view's JSON
 * @param {(cli: string, args: string[]) => Promise<any>} reader
 */
async function readMrExtras(t, raw, reader) {
  const get = (route) => {
    const c = gitlab.projectApiCommand(t, route);
    return Promise.resolve().then(() => reader(c.cli, c.args)).catch((e) => { warn(route, e); return null; });
  };
  // a list route, every page (paged.js): a long MR passes 100 discussions soon (each system note is one)
  const pages = (route) => readPages((r) => {
    const c = gitlab.projectApiCommand(t, r);
    return Promise.resolve().then(() => reader(c.cli, c.args));
  }, route).catch((e) => { warn(route, e); return null; });
  const mr = `merge_requests/${t.id}`;
  const [commits, discussions, approvals, reviewers] = await Promise.all([
    pages(`${mr}/commits`), pages(`${mr}/discussions`), get(`${mr}/approvals`), get(`${mr}/reviewers`),
  ]);
  const all = list(discussions);
  return {
    raw: {
      ...raw,
      headRefOid: raw?.sha || null,
      commits: list(commits).filter((c) => c?.id).reverse().map((c) => ({
        oid: c.id, messageHeadline: c.title || '', authors: [{ name: c.author_name }], committedDate: c.committed_date || c.authored_date || '',
      })),
      comments: all.filter((d) => !isThread(d)).flatMap(peopleNotes).map((n) => ({ createdAt: n.created_at, author: { login: n.author?.username }, body: n.body })),
      reviews: list(approvals?.approved_by).filter((a) => a?.user?.username).map((a) => ({
        id: `approval:${a.user.username}`, author: { login: a.user.username }, state: 'APPROVED', body: '', submittedAt: null,
      })),
      latestReviews: latestReviewsOf(approvals, reviewers),
      // #317: whether the signed-in account may approve (the project's approval rules; null when unread)
      canApprove: approvals ? approvals.user_can_approve !== false : null,
    },
    threads: all.filter(isThread).map(threadOf),
  };
}

module.exports = {
  changeOf,
  filesApi,
  readMrExtras,
};
