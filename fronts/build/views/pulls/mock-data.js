// @ts-check
// PRs screen's Preview (lab): the sample data it draws, shaped as the engine will have to deliver it. This shape is
// the contract for the engine's later work (each block names the channel or field it stands for); the real screen
// swaps this fixture for those channels and keeps the drawing (pulls-preview.js). Static and in English like every
// source text: titles, bodies, comments and agents' answers are user content (never translated). Times are built at
// load from minutes ago, so ages read naturally.
//
// The list is delivered (#225): pulls:list (packages/engine/service/channels/pulls.js, run-pr.js listPulls) takes a
// state and filters and answers { projectId, repo, platform, counts: { open, merged, closed }, pulls: [Pull],
// nextCursor }; its Pull schema lives in the channel.
// The detail's head is delivered (#226): pulls:detail (channels/pulls.js, domains/run/pull-detail.js readPullDetail)
// takes { projectId, url } of any PR (a run's, a person's, a bot's) and answers { error } or
//   { body, labels: [name], reviewers: [{ login, state }],
//     run: { id, workflow, issue, gates: [{ name, status: approved | passed | failed | waiting, by, at }] } | null,
//     fixRounds: { used, max, tokens },
//     timeline: [{ kind: run_started | gate | opened | checks | review | fix_round | commit | comment, at, actor, ...}]
//       (the run's events and the PR's in one list by time: gate { name, status }, opened { commits, files },
//        checks { passed, total, status }, review { state }, comment { body }, commit { sha, message },
//        fix_round { round, commit }) };
// The files and commits are delivered (#227): pulls:detail also answers (domains/run/pull-files.js)
//   { files: [{ path, status: modified | added | removed | renamed, additions, deletions, fixRound, viewed }]
//       (from the platform's PR files; fixRound: the agents' round that last touched it; viewed: the owner's mark,
//        kept by the app through pulls:viewed),
//     diffs: { [path]: { commit, hunks: [{ header, lines: [{ kind: context | add | del, old, new, text }] }] } }
//       (a large file is left out: pulls:files with its path reads it; pulls:files with a commit, that commit's),
//     commits: [{ sha, message, author, at, ci: passed | failed | running | unknown }],
//     sinceReview: { commits: [sha], files: [path] } | null,   (what changed since the owner's last review; null:
//       the owner never reviewed it)
//     changesError?: why the files cannot be read (only then) };
// Threads, reviews and the draft are delivered (#228): pulls:detail also answers
//   { threads: [{ id, path, line, resolved, comments: [{ id, author, body, at, agent: { round } | null }] }]
//       (every review thread, resolved ones too, domains/run/pull-detail.js),
//     reviews: [{ id, author, state: CHANGES_REQUESTED | APPROVED | COMMENTED, body, at }] };
// and the review draft is pulls:draft / draftAdd / draftRemove (domains/run/pull-drafts.js, kept in the workspace):
//   reviewDraft: { comments: [{ id, path, line, body, to: agent | github }] }, sent with pulls:submitReview or
//   pulls:sendToAgents; replies and resolutions go through pulls:reply / pulls:resolveThread.
// The checks are delivered (#229): pulls:detail also answers
//   { checks: [{ name, bucket: pass | fail | pending | skipping, durationSec, url, log? }] }
//       (log: a failed check's last lines, null when unread; Rerun is pulls:rerunCheck, "Open a fix run" pulls:fixRun).
// The Preview draws those parts from the channels, never from here (the review screen still falls back to them):
// details[number]'s checks below are sample data only.
// Browser: window.PullsMockData = { details }.

(() => {
  const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
  const repo = 'eduardogalbiati/craftorio';
  const url = (n) => `https://github.com/${repo}/pull/${n}`;
  const details = {
    909: {
      threads: [
        { id: 'PRRT_1', path: 'fronts/build/views/pulls/pulls.js', line: 44, resolved: false, comments: [
          { id: 'c1', author: 'eduardogalbiati', body: 'This removes and recreates the badge on every read; could it just change the number?', at: ago(322), agent: null },
          { id: 'c2', author: 'craftorio-bot', body: 'The badge is reused now and only its number changes. The test covers switching projects.', at: ago(310), agent: { round: 1 } },
        ] },
        { id: 'PRRT_2', path: 'fronts/build/views/pulls/pulls.js', line: 43, resolved: false, comments: [
          { id: 'c3', author: 'eduardogalbiati', body: 'Could you rename makeBadge to countBadge?', at: ago(30), agent: null },
        ] },
      ],
      reviews: [
        { id: 'PRR_1', author: 'eduardogalbiati', state: 'CHANGES_REQUESTED', body: 'The English text is missing.', at: ago(322), answer: { body: 'Added pulls.count_title to en.json.', round: 1 } },
      ],
      files: [
        { path: 'fronts/build/views/pulls/pulls.js', status: 'modified', additions: 14, deletions: 6, fixRound: 1, viewed: false },
        { path: 'packages/shared/i18n/en.json', status: 'modified', additions: 3, deletions: 0, fixRound: 1, viewed: false },
        { path: 'fronts/build/views/pulls/pulls.css', status: 'modified', additions: 2, deletions: 1, fixRound: null, viewed: true },
        { path: 'fronts/build/test/renderer-pulls-909.test.js', status: 'added', additions: 19, deletions: 0, fixRound: null, viewed: true },
      ],
      diffs: {
        'fronts/build/views/pulls/pulls.js': { commit: 'a1b2c3d', hunks: [{ header: '@@ -40,6 +40,8 @@ function paintMenu(count)', lines: [
          { kind: 'context', old: 40, new: 40, text: '    if (!btn) return;' },
          { kind: 'del', old: 41, new: null, text: "    btn.querySelector('[data-testid=\"pulls-menu-count\"]')?.remove();" },
          { kind: 'add', old: null, new: 41, text: "    let badge = btn.querySelector('[data-testid=\"pulls-menu-count\"]');" },
          { kind: 'add', old: null, new: 42, text: '    if (!count) { badge?.remove(); return; }' },
          { kind: 'add', old: null, new: 43, text: '    if (!badge) badge = btn.appendChild(makeBadge());' },
          { kind: 'add', old: null, new: 44, text: '    badge.textContent = String(count);' },
          { kind: 'context', old: 42, new: 45, text: '  }' },
        ] }] },
      },
      checks: [
        { name: 'lint', bucket: 'pass', durationSec: 41 }, { name: 'types (tsc)', bucket: 'pass', durationSec: 62 },
        { name: 'unit · engine', bucket: 'pass', durationSec: 190 }, { name: 'unit · renderer', bucket: 'pass', durationSec: 120 },
        { name: 'e2e · onboarding', bucket: 'pass', durationSec: 360 }, { name: 'e2e · run chat', bucket: 'pending', durationSec: null },
        { name: 'build · windows', bucket: 'pending', durationSec: null }, { name: 'build · mac', bucket: 'pending', durationSec: null },
        { name: 'build · linux', bucket: 'pass', durationSec: 180 }, { name: 'secrets scan', bucket: 'pass', durationSec: 20 },
        { name: 'CodeQL', bucket: 'pass', durationSec: 130 }, { name: 'dependency review', bucket: 'pass', durationSec: 15 },
      ].map((c) => ({ url: url(909) + '/checks', ...c })),
      commits: [
        { sha: '3f2a91c', message: 'Repaint the PRs count after a language change', author: 'craftorio-bot', at: ago(470), ci: 'passed' },
        { sha: '8be04d1', message: 'Test: the count survives a language change', author: 'craftorio-bot', at: ago(467), ci: 'passed' },
        { sha: 'a1b2c3d', message: 'Reuse the count badge; add the English text', author: 'craftorio-bot', at: ago(310), ci: 'running' },
      ],
      sinceReview: { commits: ['a1b2c3d'], files: ['fronts/build/views/pulls/pulls.js', 'packages/shared/i18n/en.json'] },
      reviewDraft: { comments: [
        { path: 'fronts/build/views/pulls/pulls.js', line: 43, body: 'Rename makeBadge to countBadge.', to: 'agent' },
        { path: 'packages/shared/i18n/en.json', line: 212, body: 'Use "Need you" instead of "Needs you".', to: 'agent' },
      ] },
    },
  };

  window.PullsMockData = { details };
})();
