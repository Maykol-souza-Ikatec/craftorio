// Runs board data (LAB, views/runsboard/): the one data source the redesigned Runs screen reads,
// today a MOCK with fixed demo runs. Replace the bodies of load / detail / act with real calls
// (api.* channels) and keep the shapes below: runsboard.js only ever talks to window.RunsBoardData.
//
// Contract (every function is async, so a real IPC/HTTP call drops in without touching the screen):
// - load(query) → snapshot. query: { status: 'all'|'running'|'waiting'|'success'|'failed',
//   workflow: id|'all', origin: 'all'|'manual'|'roadmap'|'pipeline', period: '24h'|'7d'|'30d',
//   q: text, showSim: boolean }. snapshot:
//   { source, summary, attention[], running[], done[] (day groups), counts{status → n}, workflows[], origins[] }
//   - summary: { running, activeAgents, queued, waiting: { count, sinceMin, step }, last24h:
//     { success, failed, prevRate }, spent: { usd, tokens, perRunUsd }, avgMinutes, avgRounds, targetRounds }
//   - attention[]: { runId, issue, title, reason: 'review'|'tests_failed'|'suite_failed', sinceMin }
//   - running[]: a run (below) plus { progress (0-100), activity: 'reviewer'|'developer'|'gate'…, waiting, etaMinutes }
//   - done[]: { day: 'today'|'yesterday', totals: { runs, success, failed, usd }, runs[], collapsed }
//   - a run: { id, status, issue, title, workflow, origin: { kind, stage }, startedAt (ISO), minutes,
//     estimateDeltaPct, rounds, usd, tokens, steps: { <STEP id>: 'done'|'running'|'waiting'|'failed'|'pending'|'skipped' },
//     result: { kind: 'pr_merged'|'pr_open'|'no_pr'|'children', pr, delivered, total }, error, children[] }
// - detail(runId) → { id, runId, status, issue, title, minutes, usd, rounds, maxRounds, timeline[] }
//   timeline[]: { step, agent, model, minutes, usd, state, note: { key, …values } | null, log[] }
// - act(action, runId) → { ok, mock }: retry | open | diff | review | skip_review | new_run | open_folder | retry_failed
// STEPS: the step columns, in order (labels: runsboard.step_<id>).
// Browser: window.RunsBoardData; Node: module.exports.
(function (root) {
  const STEPS = ['tests', 'develop', 'your_review', 'review', 'validate', 'merge'];
  const MIN = 60000;
  const ago = (m) => new Date(Date.now() - m * MIN).toISOString();
  const steps = (s) => Object.fromEntries(STEPS.map((id, i) => [id, s[i] || 'pending']));

  // ---- the mock: demo runs of the demo-app project -------------------------------------------
  const RUNNING = [
    { id: '20261203-2257-run016', status: 'running', issue: 16, title: 'Keyboard focus is lost after closing a dialog', workflow: 'software-development-local-hero',
      origin: { kind: 'roadmap', stage: 2 }, startedAt: ago(52), minutes: 52, rounds: 2, usd: 1.84, tokens: 21000,
      steps: steps(['skipped', 'done', 'skipped', 'running', 'pending', 'pending']), progress: 45, activity: 'reviewer', waiting: false, etaMinutes: 40 },
    { id: '20261203-2214-run015', status: 'running', issue: 15, title: 'Run safety: one app per workspace, run owners, safe writes and a resume dialog', workflow: 'software-development-local-hero',
      origin: { kind: 'roadmap', stage: 2 }, startedAt: ago(95), minutes: 95, rounds: 1, usd: 0.92, tokens: 12000,
      steps: steps(['skipped', 'done', 'waiting', 'pending', 'pending', 'pending']), progress: 35, activity: 'gate', waiting: true, etaMinutes: 40 },
  ];
  const TODAY = [
    { id: '20261203-2259-readme', status: 'success', title: 'Write the README of the new project', workflow: 'ai-development-local-hero', origin: { kind: 'manual' },
      startedAt: ago(70), minutes: 40, estimateDeltaPct: -12, rounds: 1, usd: 1.31, tokens: 2400000, steps: steps(['done', 'done', 'skipped', 'done', 'done', 'done']), result: { kind: 'pr_merged', pr: 241 } },
    { id: '20261203-2249-pagination', status: 'success', title: 'Add pagination to the API', workflow: 'software-development', origin: { kind: 'pipeline' },
      startedAt: ago(80), minutes: 45, estimateDeltaPct: 18, rounds: 2, usd: 0.88, tokens: 31000, steps: steps(['done', 'done', 'skipped', 'done', 'done', 'done']), result: { kind: 'pr_open', pr: 239 } },
    { id: '20261203-2149-delivery', status: 'failed', title: 'Deliver the planned issues #201, #202 and #203', workflow: 'backlog-delivery', origin: { kind: 'manual' },
      startedAt: ago(140), minutes: 90, rounds: null, usd: 2.47, tokens: 64000, steps: null, result: { kind: 'children', delivered: 1, total: 3 },
      children: [
        { id: '20261203-2150-run201', status: 'success', issue: 201, title: 'Add a /health endpoint', workflow: 'software-development', origin: { kind: 'manual' },
          startedAt: ago(139), minutes: 30, rounds: 1, usd: 0.71, tokens: 18000, steps: steps(['done', 'done', 'skipped', 'done', 'done', 'done']), result: { kind: 'pr_merged', pr: 236 } },
        { id: '20261203-2150-run202', status: 'failed', issue: 202, title: 'Rate-limit the login form', workflow: 'software-development', origin: { kind: 'manual' },
          startedAt: ago(139), minutes: 30, rounds: 3, usd: 1.76, tokens: 46000, steps: steps(['done', 'done', 'skipped', 'done', 'failed', 'pending']), result: { kind: 'no_pr' }, error: 'tests' },
        { id: '20261203-2151-run203', status: 'cancelled', issue: 203, title: 'Show the API version in the footer', workflow: 'software-development', origin: { kind: 'manual' },
          startedAt: ago(138), minutes: 0, rounds: 0, usd: 0, tokens: 0, steps: steps([]), result: { kind: 'no_pr' } },
      ] },
  ];
  const YESTERDAY = { day: 'yesterday', totals: { runs: 21, success: 15, failed: 6, usd: 18.4 }, runs: [], collapsed: true };
  const DETAILS = {
    '20261203-2150-run202': { maxRounds: 3, timeline: [
      { step: 'tests', agent: 'Tester', model: 'Sonnet', minutes: 4, usd: 0.12, state: 'done', note: { key: 'tests_written', n: 6 } },
      { step: 'develop', agent: 'Developer', model: 'Opus', minutes: 14, usd: 1.21, state: 'done', note: { key: 'files_changed', n: 5, added: 182, removed: 40 } },
      { step: 'validate', agent: 'Suite', model: null, minutes: 12, usd: 0.43, state: 'failed', note: { key: 'tests_failed', failed: 3, total: 41 },
        log: ['✕ login › blocks after 5 tries', '✕ login › resets after 15 min', '✕ login › counts per IP'] },
      { step: 'merge', agent: null, model: null, minutes: null, usd: null, state: 'pending', note: { key: 'not_reached' } },
    ] },
  };

  const all = () => [...RUNNING, ...TODAY.flatMap((r) => [r, ...(r.children || [])])];
  const findRun = (id) => all().find((r) => r.id === id);
  const statusOf = (r) => (r.waiting ? 'waiting' : r.status);
  function matches(r, q) {
    if (q.workflow && q.workflow !== 'all' && r.workflow !== q.workflow && !(r.children || []).some((c) => c.workflow === q.workflow)) return false;
    if (q.origin && q.origin !== 'all' && r.origin?.kind !== q.origin) return false;
    if (q.status && q.status !== 'all' && statusOf(r) !== q.status && !(r.children || []).some((c) => statusOf(c) === q.status)) return false;
    const text = (q.q || '').trim().toLowerCase();
    const hay = `${r.issue ? `#${r.issue} ` : ''}${r.title} ${r.workflow} ${r.result?.pr ? `#${r.result.pr}` : ''} ${(r.children || []).map((c) => `#${c.issue} ${c.title}`).join(' ')}`;
    return !text || hay.toLowerCase().includes(text);
  }

  async function load(query = {}) {
    const today = TODAY.filter((r) => matches(r, query));
    return {
      source: 'mock',
      summary: {
        running: RUNNING.length, activeAgents: 4, queued: 1,
        waiting: { count: 1, sinceMin: 38, step: 'your_review' },
        last24h: { success: 38, failed: 22, prevRate: 71 },
        spent: { usd: 29.49, tokens: 110100, perRunUsd: 0.78 },
        avgMinutes: 47, avgRounds: 1.6, targetRounds: 1.2,
      },
      attention: [
        { runId: '20261203-2214-run015', issue: 15, title: 'Run safety', reason: 'review', sinceMin: 38 },
        { runId: '20261203-2150-run202', issue: 202, title: 'Rate-limit', reason: 'tests_failed' },
        { runId: '20261203-2050-run013', issue: 13, title: 'Run reports', reason: 'suite_failed' },
      ],
      running: RUNNING.filter((r) => matches(r, query)),
      done: [{ day: 'today', totals: { runs: 5, success: 2, failed: 2, usd: 6.12 }, runs: today }, YESTERDAY],
      counts: { all: 62, running: 2, waiting: 1, success: 38, failed: 22 },
      workflows: [...new Set(all().map((r) => r.workflow))].sort(),
      origins: ['manual', 'roadmap', 'pipeline'],
    };
  }

  async function detail(runId) {
    const r = findRun(runId);
    if (!r) return null;
    const d = DETAILS[runId] || { maxRounds: 3, timeline: Object.entries(r.steps || {}).filter(([, s]) => s !== 'skipped').map(([step, state]) => ({ step, state, minutes: null, usd: null, note: null })) };
    return { id: r.id, runId: r.id, status: statusOf(r), issue: r.issue, title: r.title, minutes: r.minutes, usd: r.usd, rounds: r.rounds, maxRounds: d.maxRounds, timeline: d.timeline };
  }

  // Clicks have no behaviour yet: they resolve so the screen can say what would happen.
  async function act(action, runId = null) { return { ok: true, mock: true, action, runId }; }

  const api = { source: 'mock', STEPS, load, detail, act };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RunsBoardData = api;
})(typeof window !== 'undefined' ? window : globalThis);
