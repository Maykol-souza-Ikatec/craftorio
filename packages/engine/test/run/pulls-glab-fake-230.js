// #230 test helper (not a test: no *.test.js suffix): a fake `glab` for the MRs screen on GitLab (list, detail, changes,
// commits, discussions, approvals, the review actions, merge / close, the PR monitor's reads). It stands in for both of
// the host's seams, as ./pulls-gh-fake-228.js does: `reader(cli, args)` (host.readPrJson: resolves the parsed JSON or
// rejects) and `runner(cli, args)` (host.runPrCommand: resolves { exit_code, output }). Every call of either is recorded
// in `calls` ({ via, cli, args, sent, write }); `writes()` lists the ones that change the MR:
//   - `glab mr note|approve|revoke|merge|close|reopen|update …`,
//   - `glab api … -X|--method POST|PUT|PATCH|DELETE` (also --method=X), `glab api … --input <file>`, and a `glab api`
//     call with fields (-f / -F / --field / --raw-field) and no method (glab then POSTs, as the real CLI does).
// `sent` is the call's args joined by spaces, plus the content of the file given with `--input <file>`.
// The fake is lenient about the exact flags (the developer picks the glab calls); it routes by command and path:
//   - `glab mr list` [--merged | --closed | --all] [--author <u>] [--search <words>] [--draft] [--per-page N]
//     [--page N] [--output json] → GitLab's MR JSON (closed lists only the closed ones, as GitLab's state=closed does);
//   - `glab mr view <iid | url> [--output json]` → the MR's whole JSON (an unknown iid: glab's 404 error);
//   - `glab api projects/<4242 | acme%2Fshop>[/…][?query]` (a leading / or a --hostname flag are fine):
//       ''                                   the project (permissions: Maintainer)
//       merge_requests[?state=&author_username=&search=&per_page=&page=]   the list (opened | merged | closed | all)
//       merge_requests/:iid                  the MR
//       merge_requests/:iid/changes          the MR with `changes` (GitLab's diffs)
//       merge_requests/:iid/diffs            the diffs (page 2 and later: [])
//       merge_requests/:iid/commits          the commits, newest first as GitLab answers
//       merge_requests/:iid/discussions      the discussions (system notes included, as GitLab does)
//       merge_requests/:iid/notes            every note, flat
//       merge_requests/:iid/approvals        { approved, approvals_left, approved_by: [{ user }] }
//       merge_requests/:iid/reviewers        [{ user, state }]
//       merge_requests/:iid/pipelines        the MR's pipelines
//       repository/commits/:sha[/diff | /statuses]   a commit (by its full or short sha), its diff, its statuses
//       pipelines/:id[/jobs], pipelines?sha=  a pipeline, its jobs (MR 14's pipeline 614: lint failed 41.2 s, test
//                                            success 95 s, pages skipped; once lint is retried, its new pending job)
//       jobs/:id[/trace]                     a job, its trace (plain text; only lint 9141 has one, ANSI colours and
//                                            section markers included as GitLab's runner writes them)
//     `glab ci trace <job>` → the trace; `glab ci view|get <job>` → the job; `glab ci retry <job>` and
//     `glab api …/jobs/<id>/retry -X POST` are writes (a retried lint shows pending in the pipeline's jobs).
//     fakeGlab({ fork: <iid> }): that MR's source project is a fork (source_project_id ≠ target_project_id);
//     fakeGlab({ traceFails: '<text>' }): every trace read fails with that text.
//       members/all/:id                      the member's access_level
//     `glab api user` → the signed-in account (eduardo). Any other read: {}.
// fakeGlab({ denied: '<glab error text>' }): every write fails with that text (the runner: exit_code 1 and the text as
// output; the reader: rejects with it); the reads still answer. The repository acme/limited answers GitLab's 429.
// Review fixes (#230):
//   - a list route honours ?per_page= (GitLab's default 20, at most 100) and ?page= for the discussions;
//     fakeGlab({ manyDiscussions: N }) puts N system-note discussions ("added 1 commit") before MR 11's own ones, as
//     GitLab answers them oldest first: with N = 105, MR 11's threads are only on the second page of 100;
//   - a new diff discussion (POST merge_requests/:iid/discussions with a `position`, from the --input JSON file or
//     position[key]=value fields) is checked as GitLab does against the MR's diff: the position's old_path must be the
//     diff's old_path (a renamed file: its old name), an added line takes new_line only, a removed line old_line only,
//     an unchanged (context) line both; anything else is refused with GitLab's 400 "line_code can't be blank";
//   - fakeGlab({ failOnce: /re/ }): the first write whose `sent` matches fails (glab's 500), later ones succeed;
//   - fakeGlab({ readDenied: '<glab error text>' }): every read of a merge request fails with that text (no access);
//   - each call records `failed` (true when it was answered with an error) and `input` (the --input JSON, parsed).
// Fixtures of gitlab.com/acme/shop (project id 4242):
//   open    11 (a run's, ready: pipeline success, mergeable; the detail's MR: discussions D1 open, D2 resolved, a
//              general note by carol, a system note; approvals by ana; reviewer bob asked for changes; files and commits)
//           12 (a run's, changes requested), 13 (a run's, pipeline running), 14 (renovate-bot, a bot: pipeline failed),
//           15 (a person's draft, no pipeline), 16 (a person's, no run, ready, approved: the one Merge / Close act on)
//   merged  21 (a run's, by ana), 22 (by eduardo)
//   closed  31, 32 (dependabot-bot, a bot)
const fs = require('fs');

const HOST = 'gitlab.com';
const PATH = 'acme/shop';
const PROJECT_ID = 4242;
const REPO = `https://${HOST}/${PATH}`;
const LIMITED_REPO = `https://${HOST}/acme/limited`;
const TOO_MANY = 'glab: 429 Too Many Requests (GET https://gitlab.com/api/v4/projects/acme%2Flimited/merge_requests)';
const urlOf = (n) => `${REPO}/-/merge_requests/${n}`;
const at = (hhmm) => `2026-11-20T${hhmm}:00.000Z`;
const sha = (short) => `${short}${'0'.repeat(40 - short.length)}`;

// the reply a run leaves on a discussion it fixed (run-pr.js replyText, fix round 1, commit bbb2222)
const AGENT_REPLY = 'Addressed in bbb2222 by an AI agent (craftorio), at the repository owner\'s request. Resolving this thread is left to the reviewer.';

// GitLab users (id: the members' access below)
const USERS = {
  eduardo: { id: 1, username: 'eduardo', name: 'Eduardo', bot: false },
  bob: { id: 2, username: 'bob', name: 'Bob', bot: false },
  carol: { id: 3, username: 'carol', name: 'Carol', bot: false },
  ana: { id: 4, username: 'ana', name: 'Ana', bot: false },
  renovate: { id: 90, username: 'renovate-bot', name: 'Renovate Bot', bot: true },
  dependabot: { id: 91, username: 'dependabot-bot', name: 'Dependabot', bot: true },
};
// access levels: Maintainer 40, Developer 30, Reporter 20
const ACCESS = { 1: 40, 2: 30, 3: 20, 4: 40, 90: 30, 91: 30 };
const user = (key) => ({ ...USERS[key], state: 'active', web_url: `https://${HOST}/${USERS[key].username}` });

const pipeline = (id, status, short = 'bbb2222') => ({ id, iid: id, project_id: PROJECT_ID, sha: sha(short), ref: 'feat', status, source: 'merge_request_event', web_url: `${REPO}/-/pipelines/${id}` });

const mr = (iid, extra = {}) => ({
  id: 70000 + iid, iid, project_id: PROJECT_ID, title: `MR ${iid}`, description: `The description of !${iid}.`, state: 'opened',
  created_at: at('10:20'), updated_at: at('12:00'), merged_by: null, merge_user: null, merged_at: null, closed_by: null, closed_at: null,
  target_branch: 'main', source_branch: `feat-${iid}`, user_notes_count: 0, upvotes: 0, downvotes: 0,
  author: user('eduardo'), assignees: [], reviewers: [], source_project_id: PROJECT_ID, target_project_id: PROJECT_ID,
  labels: [], draft: false, work_in_progress: false, milestone: null, merge_when_pipeline_succeeds: false,
  merge_status: 'can_be_merged', detailed_merge_status: 'mergeable', has_conflicts: false, blocking_discussions_resolved: true,
  sha: sha(`h${iid}aaaa`), merge_commit_sha: null, squash_commit_sha: null, reference: `!${iid}`,
  references: { short: `!${iid}`, relative: `!${iid}`, full: `${PATH}!${iid}` }, web_url: urlOf(iid),
  head_pipeline: pipeline(500 + iid, 'success', `h${iid}aaaa`), pipeline: null, squash: false,
  ...extra,
});
const merged = (iid, by, when, extra = {}) => mr(iid, { state: 'merged', merged_by: user(by), merge_user: user(by), merged_at: when, closed_at: null, detailed_merge_status: 'not_open', merge_commit_sha: sha(`m${iid}cccc`), ...extra });
const closed = (iid, when, extra = {}) => mr(iid, { state: 'closed', closed_at: when, closed_by: user('eduardo'), detailed_merge_status: 'not_open', ...extra });

const MR11 = mr(11, {
  title: 'Fix the MRs count', description: 'Closes #902. The count is repainted after a language change.', labels: ['bug', 'ui'],
  reviewers: [user('bob'), user('ana')], sha: sha('bbb2222'), head_pipeline: pipeline(611, 'success', 'bbb2222'),
  diff_refs: { base_sha: sha('aaa0000'), start_sha: sha('aaa0000'), head_sha: sha('bbb2222') },
});
const OPEN = [
  MR11,
  mr(12, { title: 'Files changed tab', detailed_merge_status: 'requested_changes', merge_status: 'cannot_be_merged' }),
  mr(13, { title: 'Resume after WSL goes down', head_pipeline: pipeline(613, 'running', 'h13aaaa') }),
  mr(14, { title: 'Update dependency electron to v33.3.1', description: 'This MR updates electron.', author: user('renovate'), source_branch: 'renovate/electron', labels: ['dependencies'], head_pipeline: pipeline(614, 'failed', 'h14aaaa'), created_at: at('09:00') }),
  mr(15, { title: 'Draft: Docs: onboarding flow', draft: true, work_in_progress: true, head_pipeline: null, detailed_merge_status: 'draft_status' }),
  mr(16, { title: 'Kit: tabs keyboard', description: 'Arrow keys move between the tabs.', author: user('carol') }),
];
const MERGED = [
  merged(21, 'ana', '2026-11-30T10:00:00.000Z', { title: 'Run chat: one card per MR' }),
  merged(22, 'eduardo', '2026-11-29T08:00:00.000Z', { title: 'Kit: tabs' }),
];
const CLOSED = [
  closed(31, '2026-11-29T09:00:00.000Z', { title: 'Spike: isolate runs in containers' }),
  closed(32, '2026-11-26T09:00:00.000Z', { title: 'Update lodash', author: user('dependabot') }),
];
const ALL = [...OPEN, ...MERGED, ...CLOSED];

// the runs that opened an MR (run-pr.js listPulls' runs: [{ id, pr: { url } }])
const RUNS = [11, 12, 13, 21].map((n) => ({ id: `r${n}`, pr: { url: urlOf(n) } }));

// ---- MR 11's discussions: D1 open (bob asks on src/count.js:12, the run's fix round 1 answers, bob thanks), D2 resolved
// (ana asks on src/badge.js:4, eduardo answers), D3 carol's general note (not resolvable), D4 a system note
const D1 = '6a9c1750b37d513a43987b574953fceb50b03ce7';
const D2 = '87805b7c09016a7058e91bdbe7b29d1f284a39e6';
const D3 = '3c1a8e5f2d7b4a6c9e0f1b2d3c4e5f6a7b8c9d0e';
const D4 = 'f0e1d2c3b4a5968778695a4b3c2d1e0f9a8b7c6d';
const position = (newPath, newLine) => ({ base_sha: sha('aaa1111'), start_sha: sha('aaa1111'), head_sha: sha('bbb2222'), position_type: 'text', old_path: newPath, new_path: newPath, old_line: null, new_line: newLine });
const note = (id, who, body, hhmm, extra = {}) => ({
  id, type: null, body, attachment: null, author: user(who), created_at: at(hhmm), updated_at: at(hhmm), system: false,
  noteable_id: 70011, noteable_type: 'MergeRequest', noteable_iid: 11, resolvable: false, confidential: false, internal: false, ...extra,
});
const diffNote = (id, who, body, hhmm, pos, resolved) => note(id, who, body, hhmm, { type: 'DiffNote', position: pos, resolvable: true, resolved, resolved_by: resolved ? user('ana') : null, resolved_at: resolved ? at('10:46') : null });
const DISCUSSIONS = {
  11: [
    { id: D1, individual_note: false, notes: [
      diffNote(101, 'bob', 'Rename this to itemCount.', '11:00', position('src/count.js', 12), false),
      diffNote(102, 'eduardo', AGENT_REPLY, '11:21', position('src/count.js', 12), false),
      diffNote(103, 'bob', 'Thanks, looks right.', '11:30', position('src/count.js', 12), false),
    ] },
    { id: D2, individual_note: false, notes: [
      diffNote(104, 'ana', 'Missing a null check.', '10:40', position('src/badge.js', 4), true),
      diffNote(105, 'eduardo', 'Added it.', '10:45', position('src/badge.js', 4), true),
    ] },
    { id: D3, individual_note: true, notes: [note(106, 'carol', 'Looks good on Windows too.', '10:50')] },
    { id: D4, individual_note: true, notes: [note(107, 'eduardo', 'added 1 commit\n\n* bbb2222 - commit bbb2222', '11:16', { system: true })] },
  ],
  // MR 14 (no run opened it): a note with the same text as a run's reply is no agent's answer here
  14: [
    { id: 'aa14000000000000000000000000000000000001', individual_note: false, notes: [
      diffNote(141, 'carol', 'Is this bump safe?', '09:10', position('package.json', 7), false),
      diffNote(142, 'eduardo', AGENT_REPLY, '09:20', position('package.json', 7), false),
    ] },
  ],
};
const APPROVALS = {
  11: { approved: true, approvals_required: 1, approvals_left: 0, approved_by: [{ user: user('ana') }] },
  16: { approved: true, approvals_required: 1, approvals_left: 0, approved_by: [{ user: user('ana') }] },
};
const REVIEWERS = {
  11: [{ user: user('bob'), state: 'requested_changes', created_at: at('10:30') }, { user: user('ana'), state: 'approved', created_at: at('10:30') }],
};

// ---- MR 11's changes (GitLab's diff text: no `diff --git` header, hunks only)
const COUNT_DIFF = '@@ -10,3 +10,4 @@ function count(items) {\n const list = items || [];\n-let n = 0;\n+let itemCount = 0;\n+// counted once\n return list.length;\n';
const BADGE_DIFF = '@@ -0,0 +1,3 @@\n+export function badge(n) {\n+  return n == null ? \'\' : String(n);\n+}\n';
const LEGACY_DIFF = '@@ -1,2 +0,0 @@\n-// the old count\n-module.exports = 0;\n';
const RENAME_DIFF = '@@ -1,2 +1,2 @@\n-# Guide\n+# The guide\n intro\n';
const BIG_LINES = 1200;
const BIG_DIFF = `@@ -0,0 +1,${BIG_LINES} @@\n${Array.from({ length: BIG_LINES }, (_, i) => `+  "k${i + 1}": ${i + 1},`).join('\n')}\n`;
const change = (oldPath, newPath, diff, flags = {}) => ({ old_path: oldPath, new_path: newPath, a_mode: '100644', b_mode: '100644', new_file: false, renamed_file: false, deleted_file: false, generated_file: false, diff, ...flags });
const CHANGES = {
  11: [
    change('src/count.js', 'src/count.js', COUNT_DIFF),
    change('src/badge.js', 'src/badge.js', BADGE_DIFF, { new_file: true, a_mode: '0' }),
    change('old/legacy.js', 'old/legacy.js', LEGACY_DIFF, { deleted_file: true, b_mode: '0' }),
    change('docs/guide.md', 'docs/the-guide.md', RENAME_DIFF, { renamed_file: true }),
    change('big/data.json', 'big/data.json', BIG_DIFF, { new_file: true, a_mode: '0' }),
  ],
  14: [change('package.json', 'package.json', '@@ -6,3 +6,3 @@\n {\n-  "electron": "33.2.0"\n+  "electron": "33.3.1"\n }\n')],
  16: [change('src/tabs.js', 'src/tabs.js', '@@ -1,1 +1,2 @@\n tabs();\n+keys();\n')],
};

// ---- commits (GitLab answers an MR's commits newest first); aaa1111's pipeline failed, bbb2222's passed
const commit = (short, title, who, hhmm) => ({ id: sha(short), short_id: short, title, message: `${title}\n`, author_name: who, author_email: `${who}@example.com`, authored_date: at(hhmm), committer_name: who, committer_email: `${who}@example.com`, committed_date: at(hhmm), created_at: at(hhmm), parent_ids: [], web_url: `${REPO}/-/commit/${sha(short)}` });
const COMMITS = {
  11: [commit('bbb2222', 'Repaint the count after a language change', 'eduardo', '11:15'), commit('aaa1111', 'Add the MRs count', 'eduardo', '10:15')],
  14: [commit('ddd4444', 'Update dependency electron to v33.3.1', 'renovate-bot', '08:59')],
  16: [commit('fff6666', 'Kit: tabs keyboard', 'carol', '09:30')],
};
const COMMIT_PIPELINES = { aaa1111: pipeline(601, 'failed', 'aaa1111'), bbb2222: pipeline(611, 'success', 'bbb2222'), ddd4444: pipeline(614, 'failed', 'ddd4444'), fff6666: pipeline(616, 'success', 'fff6666') };
// each commit's own diff (bbb2222 is round 1's fix: it touched src/count.js)
const COMMIT_DIFFS = {
  aaa1111: [CHANGES[11][1], CHANGES[11][2], CHANGES[11][3], CHANGES[11][4]],
  bbb2222: [change('src/count.js', 'src/count.js', COUNT_DIFF)],
  ddd4444: CHANGES[14],
  fff6666: CHANGES[16],
};
const ALL_COMMITS = Object.values(COMMITS).flat();
const commitOf = (ref) => ALL_COMMITS.find((c) => c.id === ref || c.id.startsWith(String(ref || '')) && String(ref || '').length >= 7) || null;
// #230 pipelines: a job as GitLab answers it (duration in seconds, a float; null for a job that did not run)
const job = (id, name, status, from, to, duration) => ({
  id, name, status, stage: 'test', ref: 'renovate/electron', allow_failure: false, retried: false,
  started_at: from ? at(from) : null, finished_at: to ? at(to) : null, duration, queued_duration: 1.5,
  pipeline: { id: 614, status: 'failed' }, web_url: `${REPO}/-/jobs/${id}`,
});
const JOBS = { 614: [job(9141, 'lint', 'failed', '09:00:00', '09:00:41', 41.2), job(9142, 'test', 'success', '09:00:00', '09:01:35', 95.0), job(9143, 'pages', 'skipped', null, null, null)] };
// the lint job retried: GitLab answers the new job (pending) in the pipeline's jobs, in place of the failed one
const RETRIED_LINT = { ...job(9144, 'lint', 'pending', null, null, null) };
// the failed lint job's trace, as GitLab's runner writes it (ANSI colours, section markers, \r)
const LINT_TRACE = [
  '\u001b[0KRunning with gitlab-runner 17.5.0 (abc123)',
  'section_start:1732093200:prepare_executor\r\u001b[0K\u001b[0K\u001b[36;1mPreparing the "docker" executor\u001b[0;m',
  'section_end:1732093205:prepare_executor\r\u001b[0K',
  'section_start:1732093206:step_script\r\u001b[0K\u001b[0K\u001b[36;1mExecuting "step_script" stage of the job script\u001b[0;m',
  '\u001b[32;1m$ npm run lint\u001b[0;m',
  '/builds/acme/shop/src/count.js',
  "  12:5  error  'n' is assigned a value but never used  no-unused-vars",
  '\u001b[31m✖ 1 problem (1 error, 0 warnings)\u001b[39m',
  'section_end:1732093240:step_script\r\u001b[0K',
  '\u001b[31;1mERROR: Job failed: exit code 1\u001b[0;m',
  '',
].join('\n');

const PROJECT = {
  id: PROJECT_ID, name: 'shop', path: 'shop', path_with_namespace: PATH, web_url: REPO, default_branch: 'main', visibility: 'private',
  permissions: { project_access: { access_level: 40, notification_level: 3 }, group_access: null },
};

const notFound = (what) => new Error(`glab: 404 Not Found (GET https://gitlab.com/api/v4/projects/acme%2Fshop/${what})`);
const mrOf = (iid) => ALL.find((m) => m.iid === Number(iid)) || null;
const iidOf = (ref) => Number((/(\d+)\/?$/.exec(String(ref || '')) || [])[1]);
const flag = (args, ...names) => { for (const n of names) { const i = args.indexOf(n); if (i >= 0) return args[i + 1]; } return undefined; };
const has = (args, ...names) => names.some((n) => args.includes(n));

// ---- the list: GitLab's states, the author, the search (words of the title), a page
const STATES = { opened: ['opened'], open: ['opened'], merged: ['merged'], closed: ['closed', 'locked'], all: ['opened', 'merged', 'closed', 'locked'] };
function listOf({ state = 'opened', author, search, draft, perPage = 20, page = 1 }) {
  const states = STATES[String(state).toLowerCase()] || STATES.opened;
  let list = ALL.filter((m) => states.includes(m.state));
  if (author) list = list.filter((m) => m.author.username === author);
  if (search) list = list.filter((m) => String(search).toLowerCase().split(/\s+/).filter(Boolean).every((w) => m.title.toLowerCase().includes(w) || m.description.toLowerCase().includes(w)));
  if (draft === true) list = list.filter((m) => m.draft);
  const size = Math.min(Number(perPage) || 20, 100);
  const from = (Math.max(1, Number(page) || 1) - 1) * size;
  return list.slice(from, from + size);
}
function mrList(args) {
  const state = has(args, '--all', '-A') ? 'all' : has(args, '--merged', '-M') ? 'merged' : has(args, '--closed', '-c') ? 'closed' : 'opened';
  return listOf({
    state, author: flag(args, '--author'), search: flag(args, '--search'), draft: has(args, '--draft', '-d') ? true : undefined,
    perPage: flag(args, '--per-page', '-P') || 30, page: flag(args, '--page', '-p') || 1,
  });
}

// ---- `glab api <route>`: the route, without the host flags; its path and query
function routeOf(args) {
  const skipNext = new Set(['--hostname', '-X', '--method', '-f', '-F', '--field', '--raw-field', '-H', '--header', '--input', '--jq', '-q']);
  for (let i = 1; i < args.length; i++) {
    const a = String(args[i]);
    if (skipNext.has(a)) { i += 1; continue; }
    if (a.startsWith('-')) continue;
    return a.replace(/^\//, '');
  }
  return '';
}
const PROJECT_REF = /^projects\/(?:4242|acme%2Fshop|acme\/shop)(\/[^?]*)?(?:\?(.*))?$/i;

// MR 11's discussions, `many` system-note discussions first (GitLab answers them oldest first)
function discussionsOf(iid, many = 0) {
  const own = DISCUSSIONS[iid] || [];
  if (iid !== 11 || !many) return own;
  const system = Array.from({ length: many }, (_, i) => ({
    id: `5y5${String(i).padStart(37, '0')}`, individual_note: true,
    notes: [note(10000 + i, 'eduardo', `added 1 commit\n\n* c${i} - commit ${i}`, '10:30', { system: true })],
  }));
  return [...system, ...own];
}
// one page of a list (GitLab: per_page 20 by default, at most 100)
const pageOf = (items, q) => {
  const size = Math.min(Number(q.get('per_page')) || 20, 100);
  const from = (Math.max(1, Number(q.get('page')) || 1) - 1) * size;
  return items.slice(from, from + size);
};

// #230 pipelines: a pipeline's jobs (the lint job answered by its retry once retried, as GitLab lists the latest)
const jobsOf = (id, opts) => (JOBS[id] || []).map((j) => (j.id === 9141 && opts.retried?.has(9141) ? RETRIED_LINT : j));
// a job's trace (only the failed lint job has one); fakeGlab({ traceFails }) makes every trace read fail
function traceOf(id, opts) {
  if (opts.traceFails) throw new Error(opts.traceFails);
  return id === 9141 ? LINT_TRACE : '';
}
// the job id of `glab ci trace|retry|view|get <id>` (a number), or null
const ciJobOf = (a) => (a[0] === 'ci' && /^\d+$/.test(String(a[2] || '')) ? Number(a[2]) : null);
const CI_TRACE = /^\/?projects\/[^/]+\/jobs\/(\d+)\/trace\b/;
const CI_RETRY = /^\/?projects\/[^/]+\/jobs\/(\d+)\/retry\b/;
// fakeGlab({ fork: <iid> }): that MR comes from a fork (its source project is not the target project)
const forked = (one, opts) => (one && opts.fork === one.iid ? { ...one, source_project_id: 5151 } : one);

function apiRead(route, opts = {}) {
  if (/acme(%2F|\/)limited/i.test(route)) throw new Error(TOO_MANY);
  if (opts.readDenied && /merge_requests/.test(route)) throw new Error(opts.readDenied);
  if (/^user\b/.test(route)) return user('eduardo');
  const m = PROJECT_REF.exec(route);
  if (!m) return {};
  const rest = (m[1] || '').replace(/\/+$/, '');
  const q = new URLSearchParams(m[2] || '');
  const page = Number(q.get('page') || 1);
  if (rest === '') return PROJECT;
  if (rest === '/merge_requests') {
    return listOf({ state: q.get('state') || 'all', author: q.get('author_username') || undefined, search: q.get('search') || undefined, perPage: q.get('per_page') || 20, page });
  }
  let r = /^\/merge_requests\/(\d+)(?:\/(.*))?$/.exec(rest);
  if (r) {
    const one = forked(mrOf(r[1]), opts);
    if (!one) throw notFound(`merge_requests/${r[1]}`);
    const iid = one.iid;
    const sub = r[2] || '';
    const paged = (list) => (page > 1 ? [] : list);
    if (sub === '') return one;
    if (sub === 'changes') return { ...one, changes: CHANGES[iid] || [], overflow: false };
    if (sub === 'diffs') return paged(CHANGES[iid] || []);
    if (sub === 'commits') return paged(COMMITS[iid] || []);
    if (sub === 'discussions') return pageOf(discussionsOf(iid, opts.manyDiscussions), q);
    if (sub === 'notes') return pageOf(discussionsOf(iid, opts.manyDiscussions).flatMap((d) => d.notes), q);
    if (sub === 'approvals') return APPROVALS[iid] || { approved: false, approvals_required: 0, approvals_left: 0, approved_by: [] };
    if (sub === 'approval_state') return { approval_rules_overwritten: false, rules: [] };
    if (sub === 'reviewers') return REVIEWERS[iid] || [];
    if (sub === 'pipelines') return one.head_pipeline ? [one.head_pipeline] : [];
    if (sub === 'participants') return [];
    return {};
  }
  r = /^\/repository\/commits\/([0-9a-f]+)(?:\/(diff|statuses))?$/i.exec(rest);
  if (r) {
    const c = commitOf(r[1]);
    if (!c) throw notFound(`repository/commits/${r[1]}`);
    const p = COMMIT_PIPELINES[c.short_id] || null;
    if (r[2] === 'diff') return page > 1 ? [] : COMMIT_DIFFS[c.short_id] || [];
    if (r[2] === 'statuses') return p ? [{ id: p.id, sha: c.id, ref: 'feat', status: p.status, name: 'pipeline', target_url: p.web_url }] : [];
    return { ...c, last_pipeline: p, status: p?.status ?? null, stats: null };
  }
  if (rest === '/pipelines') {
    const s = q.get('sha');
    const c = s ? commitOf(s) : null;
    return c && COMMIT_PIPELINES[c.short_id] ? [COMMIT_PIPELINES[c.short_id]] : [];
  }
  r = /^\/pipelines\/(\d+)(?:\/(jobs))?$/.exec(rest);
  if (r) {
    const p = Object.values(COMMIT_PIPELINES).concat(ALL.map((x) => x.head_pipeline).filter(Boolean)).find((x) => x.id === Number(r[1]));
    if (r[2] === 'jobs') return jobsOf(Number(r[1]), opts);
    return p || {};
  }
  // #230 pipelines: a job, its trace (plain text)
  r = /^\/jobs\/(\d+)(?:\/(trace))?$/.exec(rest);
  if (r) {
    const id = Number(r[1]);
    const one = Object.values(JOBS).flat().concat(RETRIED_LINT).find((j) => j.id === id);
    if (!one) throw notFound(`jobs/${id}`);
    return r[2] === 'trace' ? traceOf(id, opts) : one;
  }
  r = /^\/members\/all\/(\d+)$/.exec(rest);
  if (r) {
    if (!(Number(r[1]) in ACCESS)) throw notFound(`members/all/${r[1]}`);
    return { id: Number(r[1]), access_level: ACCESS[Number(r[1])] };
  }
  return {};
}

function read(args, opts = {}) {
  const a = args.map(String);
  if (a.join(' ').includes('acme/limited')) throw new Error(TOO_MANY);
  if (a[0] === 'mr' && a[1] === 'list') return mrList(a);
  if (a[0] === 'mr' && a[1] === 'view') {
    if (opts.readDenied) throw new Error(opts.readDenied);
    const one = forked(mrOf(iidOf(a[2])), opts);
    if (!one) throw notFound(`merge_requests/${iidOf(a[2])}`);
    return one;
  }
  // #230 pipelines: `glab ci trace <job>` (the trace), `glab ci view|get <job>` (the job)
  if (ciJobOf(a) !== null && a[1] === 'trace') return traceOf(ciJobOf(a), opts);
  if (ciJobOf(a) !== null && ['view', 'get'].includes(a[1])) return apiRead(`projects/${PROJECT_ID}/jobs/${ciJobOf(a)}`, opts);
  if (a[0] === 'api') return apiRead(routeOf(a), opts);
  return {};
}

// ---- a new diff discussion's position, checked as GitLab does against the MR's diff
// a GitLab diff text → its lines [{ kind: add | del | context, old, new }]
function diffLines(text) {
  const out = [];
  let o = 0;
  let n = 0;
  for (const l of String(text || '').split('\n')) {
    const h = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(l);
    if (h) { o = Number(h[1]); n = Number(h[2]); continue; }
    if (l.startsWith('+')) out.push({ kind: 'add', old: null, new: n++ });
    else if (l.startsWith('-')) out.push({ kind: 'del', old: o++, new: null });
    else if (l.startsWith(' ')) out.push({ kind: 'context', old: o++, new: n++ });
  }
  return out;
}
const LINE_CODE = 'Note {:line_code=>["can\'t be blank", "must be a valid line code"]}';
const numOrNull = (v) => (v === undefined || v === null || v === '' ? null : Number(v));
// the position of a discussion POST: the --input JSON's, or position[key]=value fields
function positionOf(args, input) {
  if (input && typeof input === 'object' && input.position) return input.position;
  const pos = {};
  for (let i = 0; i < args.length - 1; i++) {
    if (!['-f', '-F', '--field', '--raw-field'].includes(args[i])) continue;
    const m = /^position\[(\w+)\]=(.*)$/s.exec(String(args[i + 1]));
    if (m) pos[m[1]] = m[2];
  }
  return Object.keys(pos).length ? pos : null;
}
// → the 400 error text when GitLab would refuse this write, else null
function refusalOf(args, input) {
  const a = args.map(String);
  if (a[0] !== 'api') return null;
  const m = /^projects\/[^/]+\/merge_requests\/(\d+)\/discussions\/?$/.exec(routeOf(a).split('?')[0]);
  if (!m) return null;
  const pos = positionOf(a, input);
  if (!pos) return null;
  const bad = `glab: 400 Bad Request (POST https://gitlab.com/api/v4/projects/acme%2Fshop/merge_requests/${m[1]}/discussions): ${LINE_CODE}`;
  const ch = (CHANGES[Number(m[1])] || []).find((c) => c.new_path === pos.new_path);
  if (!ch || pos.old_path !== ch.old_path) return bad;
  const oldLine = numOrNull(pos.old_line);
  const newLine = numOrNull(pos.new_line);
  const line = diffLines(ch.diff).find((l) => (newLine !== null ? l.new === newLine : l.kind === 'del' && l.old === oldLine));
  if (!line) return bad;
  if (line.kind === 'add' && oldLine === null) return null;
  if (line.kind === 'del' && newLine === null) return null;
  if (line.kind === 'context' && oldLine === line.old && newLine === line.new) return null;
  return bad;
}

function inputOf(args) {
  const a = args.map(String);
  const i = a.indexOf('--input');
  if (i < 0 || !a[i + 1] || a[i + 1] === '-') return null;
  try { return JSON.parse(fs.readFileSync(a[i + 1], 'utf8')); } catch { return null; }
}

const WRITE_COMMANDS = ['note', 'approve', 'revoke', 'merge', 'close', 'reopen', 'update', 'create'];
function isWrite(args) {
  const a = args.map(String);
  if (a[0] === 'mr' && WRITE_COMMANDS.includes(a[1])) return true;
  // #230 pipelines: retrying (or cancelling / playing) a job changes the MR's pipeline
  if (a[0] === 'ci' && ['retry', 'cancel', 'play', 'run'].includes(a[1])) return true;
  if (a[0] !== 'api') return false;
  if (a.includes('--input')) return true;
  const m = a.findIndex((x) => x === '-X' || x === '--method');
  if (m >= 0) return /^(POST|PUT|PATCH|DELETE)$/i.test(a[m + 1] || '');
  const eq = a.find((x) => /^--method=/i.test(x));
  if (eq) return /^--method=(POST|PUT|PATCH|DELETE)$/i.test(eq);
  // glab api POSTs when it is given fields and no method
  return a.some((x) => ['-f', '-F', '--field', '--raw-field'].includes(x));
}

function sentOf(args) {
  const a = args.map(String);
  const i = a.indexOf('--input');
  let body = '';
  if (i >= 0 && a[i + 1] && a[i + 1] !== '-') { try { body = fs.readFileSync(a[i + 1], 'utf8'); } catch { body = ''; } }
  return [a.join(' '), body].filter(Boolean).join('\n');
}

// → { reader, runner, calls, writes() }
function fakeGlab({ denied = null, failOnce = null, readDenied = null, manyDiscussions = 0, fork = null, traceFails = null } = {}) {
  const opts = { readDenied, manyDiscussions, fork, traceFails, retried: new Set() };
  // #230 pipelines: a job retried (glab ci retry <id>, or POST jobs/<id>/retry) that succeeded
  const noteRetry = (call) => {
    const id = call.args[0] === 'ci' && call.args[1] === 'retry' ? ciJobOf(call.args) : Number((CI_RETRY.exec(routeOf(call.args)) || [])[1]) || null;
    if (id) opts.retried.add(id);
  };
  // a trace is plain text: the runner answers it as is, never as JSON
  const isTrace = (a) => (a[0] === 'ci' && a[1] === 'trace') || (a[0] === 'api' && CI_TRACE.test(routeOf(a)));
  const calls = [];
  let failedOnce = false;
  const record = (via, cli, args) => {
    const call = { via, cli, args: (args || []).map(String), sent: sentOf(args || []), input: inputOf(args || []), write: isWrite(args || []), failed: false };
    calls.push(call);
    return call;
  };
  // a write's error text (denied, failOnce, GitLab's 400 on a bad position), or null when it succeeds
  const writeFailure = (call) => {
    if (denied) return `${call.cli}: ${denied}`;
    if (failOnce && !failedOnce && failOnce.test(call.sent)) {
      failedOnce = true;
      return 'glab: 500 Internal Server Error';
    }
    return refusalOf(call.args, call.input);
  };
  const reader = async (cli, args = []) => {
    const call = record('reader', cli, args);
    if (call.write) {
      const failure = writeFailure(call);
      call.failed = !!failure;
      if (failure) throw new Error(failure);
      noteRetry(call);
      return {};
    }
    try { return read(args, opts); } catch (e) { call.failed = true; throw e; }
  };
  const runner = async (cli, args = []) => {
    const call = record('runner', cli, args);
    if (call.write) {
      const failure = writeFailure(call);
      call.failed = !!failure;
      if (!failure) noteRetry(call);
      return failure ? { exit_code: 1, output: failure } : { exit_code: 0, output: '{}' };
    }
    try {
      const out = read(args, opts);
      return { exit_code: 0, output: isTrace(call.args) ? String(out) : JSON.stringify(out) };
    } catch (e) { call.failed = true; return { exit_code: 1, output: e.message }; }
  };
  return { reader, runner, calls, writes: () => calls.filter((c) => c.write) };
}

module.exports = {
  AGENT_REPLY, at, BIG_LINES, D1, D2, D3, D4, fakeGlab, HOST, LIMITED_REPO, PATH, PROJECT_ID, REPO, RUNS, sha, TOO_MANY, urlOf,
};
