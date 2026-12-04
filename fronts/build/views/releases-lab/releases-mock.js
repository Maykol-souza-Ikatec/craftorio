// @ts-check
// Releases LAB (proto/2): the screen's data, mocked (window.ReleasesMock). The view (releases-lab.js) reads
// everything through window.ReleasesSource (releases-source.js: the engine's releases:overview, built by
// packages/engine/domains/releases/release-overview.js in these same shapes) and shows this mock when its
// "Data" switch says so, or when the engine has no releases:overview. Values come from the craftorio project on 2026-12-03 (releases:list,
// git between the tags); what the engine does not have yet (roadmap progress of a release, the train,
// candidates of the rc flow) is marked `example: true` so the screen can say so.
//
// Shapes (all money in USD, dates ISO 8601):
//   load(projectId) → {
//     projectId, flow: 'per_merge' | 'milestone' | 'train' | 'rc_stable',
//     stable: { version, date },                       // the latest stable release
//     kpis: [{ id, value, unit?, hint, hintParams?, tone? }],  // the indicator cards, in order
//     next: {                                          // what the next release holds
//       since, commits, cost, runs: [{ runId, issue, cost }],
//       issues: [{ number, title, kind: 'bug' | 'enhancement' | 'breaking' | 'security', area, complexity, impact, cost }],
//       version: { suggested, bump, last, counts: { breaking, enhancement, bug }, decidedBy, alternatives: [{ version, bump }] },
//       notes: { markdown, generated },
//       readiness: [{ id, ok, params? }],
//     },
//     flows: { per_merge, milestone, train, rc_stable }, // what only that flow shows (see each below)
//     releases: [{ id, version, tag, date, commit, latest?, issues, kinds: { bug, enhancement, security },
//                  areas: [{ name, count }], runs, cost, tests: { unit: { passed, failed }, e2e: { passed, failed } },
//                  code: { commits, files, added, removed, folders: [{ path, share }] } | null, notes }]
//   }
//   action(name, payload) → { ok, mock }  // Run checks, Ship, Hold, Promote…: no rule behind them yet

(() => {
  const ISSUES = [
    { number: 267, title: 'Project Settings as sections, with the workflow parameters per kind read from the YAML (project: true)', kind: 'enhancement', area: 'renderer', complexity: 4, impact: 4, cost: 44.34 },
    { number: 263, title: 'Documents editor: a clear primary action to accept and advance a document, with or without a run', kind: 'bug', area: 'renderer', complexity: 3, impact: 4, cost: 13.92 },
    { number: 255, title: "Security tab: a package lists its first findings with 'Ver mais', and code findings always show their file", kind: 'bug', area: 'engine', complexity: 2, impact: 2, cost: 13.79 },
    { number: 253, title: 'Roadmap: a release block from a failed run can be removed from its menu too', kind: 'bug', area: 'engine', complexity: 2, impact: 2, cost: 11.78 },
  ];

  const NOTES = [
    '### Features',
    '- Project Settings as sections, with the workflow parameters per kind read from the YAML (#267)',
    '',
    '### Fixes',
    '- Documents editor: a clear primary action to accept and advance a document (#263)',
    "- Security tab: 'Ver mais' per package, and code findings always show their file (#255)",
    '- Roadmap: a release block from a failed run can be removed from its menu (#253)',
  ].join('\n');

  const RUN_IDS = ['20261203-193120-e80a5384', '20261203-221045-6b2b5cc9', '20261203-221047-f7e64d02', '20261203-221048-15bf3433'];

  const DATA = {
    projectId: 'craftorio',
    mock: true,
    flow: 'milestone',
    stable: { version: '1.6.0', date: '2026-12-03T19:37:55.766Z' },
    kpis: [
      { id: 'since_last', value: '4h 16min', hint: 'since_last_hint', hintParams: { version: 'v1.6.0' } },
      { id: 'queued', value: 4, unit: 'issues', hint: 'queued_hint', hintParams: { count: 41 } },
      { id: 'cost', value: 83.83, unit: 'usd', hint: 'cost_hint', hintParams: { perIssue: 20.96, count: 4 } },
      { id: 'tests', value: 18884, unit: 'tests', hint: 'tests_hint', hintParams: { unit: 18208, e2e: 676, delta: 14 }, tone: 'ok' },
      { id: 'interval', value: '2h 58min', hint: 'interval_hint', hintParams: { from: '1.5.0', to: '1.6.0' } },
    ],
    next: {
      since: '2026-12-03T19:37:55.766Z',
      commits: 41,
      cost: 83.83,
      runs: ISSUES.map((i, k) => ({ runId: RUN_IDS[k], issue: i.number, cost: i.cost })),
      issues: ISSUES,
      version: {
        suggested: '1.7.0', bump: 'minor', last: '1.6.0',
        counts: { breaking: 0, enhancement: 1, bug: 3 },
        decidedBy: [267],
        alternatives: [{ version: '1.6.1', bump: 'patch' }, { version: '1.7.0', bump: 'minor' }, { version: '2.0.0', bump: 'major' }],
      },
      notes: { markdown: NOTES, generated: true },
      readiness: [
        { id: 'runs_done', ok: true, params: { done: 4, total: 4 } },
        { id: 'notes_generated', ok: false },
        { id: 'suites_pending', ok: false },
        { id: 'commits_unpushed', ok: false, params: { count: 41 } },
      ],
    },
    flows: {
      // the roadmap's release (milestones are the Craftorio roadmap's): its items before the cut line
      milestone: { example: true, name: 'v1.7', done: 4, running: 2, waiting: 3, remaining: [
        { number: null, state: 'running' }, { number: null, state: 'running' }, { number: null, state: 'backlog' },
      ] },
      // each merge is a release; a failed check waits for the owner
      per_merge: { example: true, current: { version: '1.7.0', issue: 267, bump: 'minor', step: 'checks', unitProgress: 61 },
        queue: [{ issue: 263, version: '1.7.1' }, { issue: 255, version: '1.7.2' }, { issue: 253, version: '1.7.3' }], auto: true,
        stats: { today: 2, mergeToTag: null, blocked: null } },
      // no departure time yet: configured later in the project (an issue to write)
      train: { example: true, departure: null, closesBeforeHours: 2, atRisk: [{ number: null, state: 'running' }, { number: null, state: 'gate' }] },
      rc_stable: { example: true, candidates: [
        { tag: 'v1.7.0-rc.4', issues: [267, 263, 255, 253], unit: true, e2e: true, newest: true },
        { tag: 'v1.7.0-rc.3', issues: [263, 255, 253], unit: true, e2e: true },
        { tag: 'v1.6.1-rc.2', issues: [255, 253], unit: true, e2e: false, e2eFailed: 2, held: true },
        { tag: 'v1.6.1-rc.1', issues: [253], unit: true, e2e: true },
      ] },
    },
    releases: [
      { id: 'v1.6.0', version: '1.6.0', name: '1.6.0', issueList: [], tag: 'v1.6.0', date: '2026-12-03T19:37:55.766Z', commit: 'a76b48aa4c5bd213dc2a67592b33f84cc4d552b2', latest: true,
        issues: 0, kinds: { bug: 0, enhancement: 0, security: 0 }, areas: [], runs: 1, cost: 0.03,
        tests: { unit: { passed: 18208, failed: 0 }, e2e: { passed: 676, failed: 0 } },
        code: { commits: 7, files: 48, added: 913, removed: 151, folders: [
          { path: 'packages/engine', share: 14.5 }, { path: 'apps', share: 8.3 }, { path: 'packages/engine/test', share: 8.3 }, { path: 'fronts', share: 8.3 },
          { path: 'fronts/analyser', share: 6.2 }, { path: 'fronts/plan', share: 6.2 }, { path: '.changeset', share: 6.2 }] },
        notes: '# 1.6.0\n\nNo issue closed by this release.\n\n0 runs.' },
      { id: 'v1.5.0', version: '1.5.0', name: '1.5.0', tag: 'v1.5.0',
        issueList: [
          { number: 7, title: 'A run started with scripts/run.js has no owner.json, so the app resumes it while it is still running', kind: 'bug' },
          { number: 10, title: 'Gate wait time is forgotten when a run is recovered, so answering Ship trips max_total_duration', kind: 'bug' },
          { number: 25, title: 'A project created without a remote has a way to its first issue, or is told up front it needs one', kind: 'enhancement' },
        ], date: '2026-12-03T16:39:18.344Z', commit: '39049b814a3de381b8ecaa1bd7bcb322be834a72',
        issues: 158, kinds: { bug: 82, enhancement: 74, security: 1 }, areas: [{ name: 'engine', count: 32 }, { name: 'workflows', count: 20 }, { name: 'renderer', count: 19 }, { name: 'docs', count: 2 }],
        runs: 143, cost: 3055.79,
        tests: { unit: { passed: 18195, failed: 0 }, e2e: { passed: 675, failed: 1 } },
        code: null,
        notes: '# 1.5.0\n\n- #7 A run started with scripts/run.js has no owner.json, so the app resumes it while it is still running\n- #10 Gate wait time is forgotten when a run is recovered\n- #12 Docs screen offers Create epic for items that already have their epic\n- …' },
    ],
  };

  const clone = (x) => JSON.parse(JSON.stringify(x));

  window.ReleasesMock = {
    mock: true,
    async load(projectId) { return { ...clone(DATA), projectId: projectId || DATA.projectId }; },
    async action(name, payload) { return { ok: true, mock: true, name, payload }; },
  };
})();
