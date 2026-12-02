// @ts-check
// PRs screen's Preview (lab): the sample data it draws, shaped as the engine will have to deliver it. This shape is
// the contract for the engine's later work (each block names the channel or field it stands for); the real screen
// swaps this fixture for those channels and keeps the drawing (pulls-preview.js). Static and in English like every
// source text: titles, bodies, comments and agents' answers are user content (never translated). Times are built at
// load from minutes ago, so ages read naturally.
//
// list (pulls:list, extended: today it reads open PRs only; the new version takes a state and filters):
//   { projectId, repo, platform, counts: { open, merged, closed }, pulls: [Pull] }
//   Pull: { number, title, url, author, bot, draft, state: open | merged | closed, head, base, createdAt, updatedAt,
//           commits, changedFiles, additions, deletions,
//           ci: { status: passed | failed | running | none, passed, total, failed: [name] },
//           review: { status: approved | changes_requested | required | none, by: [login] },
//           conflicts: { status: none | base }, runId, stack: { position, size } | null,
//           group: needYou | agents | waiting | others, next: { key, ...params } }   (next: the engine's word for
//           what the PR waits for: ready | changes | conflict | fixing | ci | waits_for | check_failed | draft | merged | closed)
// details[number] (pulls:detail, new; any PR, not only a run's):
//   { body, labels: [name], reviewers: [{ login, state }],
//     run: { id, workflow, issue, gates: [{ name, status: approved | passed | failed | waiting, by, at }] } | null,
//     fixRounds: { used, max, tokens },
//     timeline: [{ kind: run_started | gate | opened | checks | review | fix_round | commit | comment, at, actor, ...}]
//       (the run's events and the PR's in one list: gate { name, status }, opened { commits, files },
//        checks { passed, total, status }, review { state, requests }, fix_round { round, commit })
//     threads: [{ id, path, line, resolved, comments: [{ id, author, body, at, agent: { round } | null }] }]
//       (every review thread, resolved ones too; today only the first comment of the unresolved ones is read)
//     reviews: [{ id, author, state: CHANGES_REQUESTED | APPROVED | COMMENTED, body, at }],
//     files: [{ path, status: modified | added | removed | renamed, additions, deletions, fixRound, viewed }]
//       (from the platform's PR files, per commit; fixRound: the agents' round that last touched it; viewed: the
//        owner's mark, kept by the app),
//     diffs: { [path]: { commit, hunks: [{ header, lines: [{ kind: context | add | del, old, new, text }] }] } },
//     checks: [{ name, bucket: pass | fail | pending | skipping, durationSec, url }],
//     commits: [{ sha, message, author, at, ci: passed | failed | running }],
//     sinceReview: { commits: [sha], files: [path] },   (what changed since the owner's last review)
//     reviewDraft: { comments: [{ path, line, body, to: agent | github }] } }   (the owner's pending review, local)
// Browser: window.PullsMockData = { list, details }.

(() => {
  const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
  const repo = 'eduardogalbiati/craftorio';
  const url = (n) => `https://github.com/${repo}/pull/${n}`;
  // the platform id read from the PR url's host, not a quoted literal (#351: platform ids live in the adapters)
  const platform = new URL(url(0)).hostname.split('.')[0];
  const ci = (status, passed, total, failed = []) => ({ status, passed, total, failed });
  const pull = (o) => ({ url: url(o.number), bot: false, draft: false, state: 'open', base: 'main', stack: null, runId: null, conflicts: { status: 'none' }, createdAt: ago(o.ageMin + 30), updatedAt: ago(o.ageMin), ...o });

  const pulls = [
    pull({ number: 909, title: 'Fix: PRs menu count disappears when the language changes', author: 'craftorio-bot', head: 'fix/909-pr-count', ageMin: 300, commits: 3, changedFiles: 4, additions: 38, deletions: 9, ci: ci('passed', 12, 12), review: { status: 'changes_requested', by: ['eduardogalbiati'] }, runId: '7f67', group: 'needYou', next: { key: 'changes', count: 2 } }),
    pull({ number: 912, title: 'PRs: Files changed tab with a diff per file', author: 'craftorio-bot', head: 'feat/912-pr-files', ageMin: 120, commits: 5, changedFiles: 7, additions: 412, deletions: 38, ci: ci('passed', 12, 12), review: { status: 'approved', by: ['eduardogalbiati'] }, runId: '0d61', group: 'needYou', next: { key: 'ready' } }),
    pull({ number: 899, title: 'Kit: diff viewer in the catalogue', author: 'craftorio-bot', head: 'feat/899-kit-diff', ageMin: 2880, commits: 2, changedFiles: 3, additions: 96, deletions: 4, ci: ci('passed', 12, 12), review: { status: 'none', by: [] }, conflicts: { status: 'base' }, runId: '01b2', group: 'needYou', next: { key: 'conflict' } }),
    pull({ number: 894, title: 'Roadmap: resume a run after WSL goes down', author: 'craftorio-bot', head: 'fix/894-resume', ageMin: 20, commits: 4, changedFiles: 5, additions: 120, deletions: 31, ci: ci('running', 5, 12), review: { status: 'changes_requested', by: ['eduardogalbiati'] }, runId: '67f3', group: 'agents', next: { key: 'fixing', round: 2, max: 3 } }),
    pull({ number: 906, title: 'Engine reads review threads and files', author: 'craftorio-bot', head: 'feat/906-threads', base: 'feat/905-pull-detail', ageMin: 1440, commits: 3, changedFiles: 6, additions: 230, deletions: 12, ci: ci('running', 7, 12), review: { status: 'required', by: [] }, runId: 'a6fe', stack: { position: 2, size: 2 }, group: 'waiting', next: { key: 'ci', passed: 7, total: 12 } }),
    pull({ number: 905, title: 'pulls:detail channel in the service', author: 'craftorio-bot', head: 'feat/905-pull-detail', ageMin: 1440, commits: 2, changedFiles: 4, additions: 140, deletions: 6, ci: ci('passed', 12, 12), review: { status: 'approved', by: ['eduardogalbiati'] }, runId: 'a6fe', stack: { position: 1, size: 2 }, group: 'waiting', next: { key: 'waits_for', number: 906 } }),
    pull({ number: 903, title: 'Bump electron from 33.2.0 to 33.3.1', author: 'dependabot', bot: true, head: 'dependabot/npm/electron', ageMin: 4320, commits: 1, changedFiles: 2, additions: 4, deletions: 4, ci: ci('failed', 11, 12, ['lint']), review: { status: 'none', by: [] }, group: 'others', next: { key: 'check_failed', check: 'lint' } }),
    pull({ number: 897, title: 'Docs: onboarding flow in pt-BR', author: 'eduardogalbiati', draft: true, head: 'docs/onboarding', ageMin: 5760, commits: 1, changedFiles: 1, additions: 60, deletions: 0, ci: ci('none', 0, 0), review: { status: 'none', by: [] }, group: 'others', next: { key: 'draft' } }),
    pull({ number: 888, title: 'Run chat: one card per PR', author: 'craftorio-bot', state: 'merged', head: 'feat/888-pr-card', ageMin: 7200, commits: 4, changedFiles: 6, additions: 180, deletions: 40, ci: ci('passed', 12, 12), review: { status: 'approved', by: ['eduardogalbiati'] }, runId: '5c21', group: 'others', next: { key: 'merged' } }),
    pull({ number: 881, title: 'Spike: isolate runs in containers', author: 'eduardogalbiati', state: 'closed', head: 'spike/881-isolation', ageMin: 10080, commits: 2, changedFiles: 3, additions: 70, deletions: 2, ci: ci('passed', 12, 12), review: { status: 'none', by: [] }, group: 'others', next: { key: 'closed' } }),
  ];

  const list = {
    projectId: 'craftorio', repo, platform,
    counts: { open: pulls.filter((p) => p.state === 'open').length, merged: 48, closed: 5 },
    pulls,
  };

  const details = {
    909: {
      body: 'Closes #902. The menu lost its count when the language changed: relabelNav rewrites the label after paintMenu.',
      labels: ['bug'],
      reviewers: [{ login: 'eduardogalbiati', state: 'CHANGES_REQUESTED' }],
      run: {
        id: '7f67', workflow: 'Fix', issue: 902,
        gates: [
          { name: 'plan', status: 'approved', by: 'eduardogalbiati', at: ago(476) },
          { name: 'tests', status: 'passed', by: 'tests', at: ago(469) },
          { name: 'code review', status: 'passed', by: 'reviewer', at: ago(467) },
          { name: 'screenshots', status: 'passed', by: 'evidence', at: ago(466) },
        ],
      },
      fixRounds: { used: 1, max: 3, tokens: 18000 },
      timeline: [
        { kind: 'run_started', at: ago(480), actor: 'craftorio', issue: 902, agents: 'PO, dev, tests, reviewer' },
        { kind: 'gate', at: ago(476), actor: 'eduardogalbiati', name: 'plan', status: 'approved' },
        { kind: 'gate', at: ago(469), actor: 'tests', name: 'tests', status: 'passed', note: '412 tests · 1 new' },
        { kind: 'gate', at: ago(467), actor: 'reviewer', name: 'code review', status: 'passed', note: 'no findings' },
        { kind: 'opened', at: ago(466), actor: 'craftorio-bot', commits: 2, files: 4 },
        { kind: 'checks', at: ago(458), actor: 'GitHub Actions', status: 'passed', passed: 12, total: 12 },
        { kind: 'review', at: ago(322), actor: 'eduardogalbiati', state: 'CHANGES_REQUESTED', requests: 2 },
        { kind: 'fix_round', at: ago(310), actor: 'craftorio-bot', round: 1, commit: 'a1b2c3d' },
        { kind: 'checks', at: ago(2), actor: 'GitHub Actions', status: 'running', passed: 9, total: 12 },
      ],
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

  window.PullsMockData = { list, details };
})();
