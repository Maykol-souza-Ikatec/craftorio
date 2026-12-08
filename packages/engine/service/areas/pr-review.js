// @ts-check
// Service area: Craftorio reviews the pull requests people open (#421; the rules: engine/pr-review.js). A project with
// `pr_review.enabled` (project-manifest.js projectPrReview: Project Settings, else .craftorio/project.yaml) has its
// open PRs read every POLL_MS (run-pr.js listPulls: the run that opened each one, its author's bot flag, its head
// commit), driven by one unref'd timer (TICK_MS), like the platform triggers (areas/triggers.js). Each new head commit
// of a person's open PR (reviewStarts: never a factory run's, a bot's, a draft or a closed one; never once per poll)
// starts workflows/pr-review.yaml through the normal start (ctx.startWorkflowRun: budgets, occupancy slots, the memory
// guard), with the project's threshold and budget (the run's cost limit) and the issue the PR links (its design frames
// are the UI Reviewer's reference). A claim per PR and head (triggers.js claimEvent) keeps two apps from starting it
// twice. When the run ends, the code review's score and notes (and the UI review's notes) are posted on the PR (areas/
// pulls.js postPrReview: a GitHub review, or GitLab discussions + approval) with the PR template's gaps
// (templateFindings), once. It never merges, never pushes and never answers a gate.
// The state, per project, is <workspace>/backlog/pr-review/<id>.json: { memory: { <url>: head reviewed },
// reviews: { <url>: { status: running | approved | changes_requested | failed, score, threshold, costUsd, budgetUsd,
// runId, head, posted } } }; prReviewOf(url) gives the PRs screen its record (run-pr.js listPulls reviewOf).
// Under CRAFTORIO_SIMULATION_ONLY=1 the platform is never read nor written: nothing polls.

const fs = require('fs');
const path = require('path');
const projects = require('../../domains/project/projects');
const { projectPrReview } = require('../../domains/project/project-manifest');
const backlog = require('../../domains/backlog/backlog');
const runPr = require('../../domains/run/run-pr');
const runs = require('../../domains/run/runs');
const triggers = require('../../domains/triggers/triggers');
const prReview = require('../../engine/pr-review');
const simulation = require('../../engine/simulation');
const { withProjectDefaults } = require('../seed-runs');

const TICK_MS = 60 * 1000;
const POLL_MS = 5 * 60 * 1000;
const CACHE_MS = 10 * 1000;
const FILE = 'pr-review.yaml';

module.exports = (ctx) => {
  const stateDir = () => path.join(ctx.ws.backlog, 'pr-review');
  const plain = (projectId) => path.basename(String(projectId));
  const stateFile = (projectId) => path.join(stateDir(), `${plain(projectId)}.json`);

  function readState(projectId) {
    try {
      const s = JSON.parse(fs.readFileSync(stateFile(projectId), 'utf8'));
      return { memory: s.memory && typeof s.memory === 'object' ? s.memory : {}, reviews: s.reviews && typeof s.reviews === 'object' ? s.reviews : {} };
    } catch { return { memory: {}, reviews: {} }; }
  }
  function writeState(projectId, state) {
    fs.mkdirSync(stateDir(), { recursive: true });
    const file = stateFile(projectId);
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
    fs.renameSync(tmp, file);
    index = null; // prReviewOf reads it again
  }

  // the issue the PR links (its first "Closes #n" or "#n"), as a URL of the project's repository; '' when none
  function linkedIssue(project, body) {
    const n = backlog.referencedIssues({ title: '', body: String(body || '') })[0];
    return n != null && project.repo ? `${String(project.repo).replace(/\.git$/, '').replace(/\/$/, '')}/issues/${n}` : '';
  }

  async function startReview(project, settings, start) {
    if (ctx.budgetBlock({}, 0)) return null;
    if (ctx.slotProblem({ mock: false, projectId: project.id })) return null;
    const detail = await ctx.pullRequestDetail({ projectId: project.id, url: start.url }).catch(() => null);
    const body = detail?.body || '';
    const typed = {
      repo_path: project.folder, pr_url: start.url, head_sha: start.head, issue: linkedIssue(project, body),
      threshold: settings.threshold, budget_usd: settings.budget_usd, git_platform: backlog.platformOf(project) === 'gitlab' ? 'gl' : 'gh',
      ...(detail?.base ? { base_branch: detail.base } : {}),
    };
    const notices = [{ level: 'info', message: `Started by the PR review (#421): ${start.url} at ${String(start.head).slice(0, 12)}.` }];
    // the project's parameters first, the review's own inputs win (its threshold and budget are the project's pr_review)
    const inputs = { ...withProjectDefaults(ctx, { file: FILE, inputs: {}, projectId: project.id, notices }), ...typed };
    const started = await ctx.startWorkflowRun({ file: FILE, inputs, mock: false, projectId: project.id, notices });
    if (started?.runDir) runPr.writeTrigger(started.runDir, { kind: 'pr_review', id: `${start.number}@${start.head}`, url: start.url });
    return started ? { runId: String(started.runId), body } : null;
  }

  async function pollProject(project) {
    const settings = projectPrReview(project);
    if (!settings.enabled) return;
    const [listed] = await runPr.listPulls([project], { runs: runs.listRuns(ctx.ws.runs), withCounts: false });
    if (listed?.error || !listed?.pulls?.length) return;
    const state = readState(project.id);
    const { starts } = prReview.reviewStarts({ settings, pulls: listed.pulls, memory: state.memory });
    for (const s of starts) {
      const release = triggers.claimEvent(stateDir(), plain(project.id), `${s.number}-${s.head}`);
      if (!release) continue;
      try {
        const started = await startReview(project, settings, s);
        // a start held (budget, a busy slot) stays unreviewed: the next poll tries again
        if (!started) continue;
        const now = readState(project.id);
        now.memory[s.url] = s.head;
        now.reviews[s.url] = { status: 'running', score: null, threshold: settings.threshold, costUsd: 0, budgetUsd: settings.budget_usd, runId: started.runId, head: s.head, body: started.body, posted: false };
        writeState(project.id, now);
      } catch (e) {
        console.error(`[pr-review] ${project.id}: the review of ${s.url} could not start: ${e.message}`);
      } finally {
        release();
      }
    }
  }

  // the run's end and the outputs of its review steps; null while it runs
  function endOf(runId) {
    let events = [];
    try { events = runs.runEvents(ctx.runFolder(runId)); } catch { return null; }
    const end = events.find((e) => e.type === 'workflow.finished');
    if (!end) return null;
    const output = (id) => [...events].reverse().find((e) => e.type === 'step.finished' && e.step_id === id && !e.error)?.output || null;
    let costUsd = 0;
    try { costUsd = Number(runs.readRun(ctx.ws.runs, runId)?.costUsd) || 0; } catch { /* unknown: 0 */ }
    return { status: end.status || 'finished', code: output('code_review'), ui: output('ui_review'), costUsd };
  }

  // posts the reviews of the runs that ended since the last tick, once each (a failed post is logged, not repeated)
  async function postEnded(project) {
    const state = readState(project.id);
    let changed = false;
    for (const [url, r] of Object.entries(state.reviews)) {
      if (r.status !== 'running' || !r.runId) continue;
      const end = endOf(r.runId);
      if (!end) continue;
      changed = true;
      r.costUsd = end.costUsd;
      if (!end.code || typeof end.code.score !== 'number') { r.status = 'failed'; continue; }
      const files = [].concat(end.code.files || []);
      const notes = [...[].concat(end.code.notes || []), ...[].concat(end.ui?.notes || [])];
      const score = end.code.score;
      r.score = score;
      r.status = prReview.reviewEvent({ score, threshold: r.threshold }) === 'approve' ? 'approved' : 'changes_requested';
      const findings = prReview.templateFindings({ body: r.body, files });
      const summary = [end.code.summary, end.ui?.summary ? `UI review: ${end.ui.summary}` : null].filter(Boolean).join('\n\n');
      try {
        const res = await ctx.postPrReview({ projectId: project.id, url, review: { head: r.head, score, threshold: r.threshold, summary, notes, findings } });
        r.posted = !!res?.ok;
        if (!res?.ok) console.error(`[pr-review] ${project.id}: posting the review on ${url} failed: ${res?.error}`);
      } catch (e) {
        console.error(`[pr-review] ${project.id}: posting the review on ${url} failed: ${e.message}`);
      }
    }
    if (changed) writeState(project.id, state);
  }

  const nextAt = new Map(); // projectId -> when it polls next
  let timer = null;
  let busy = false;

  async function tick() {
    if (busy || simulation.simulationOnly()) return;
    busy = true;
    try {
      for (const project of projects.listProjects(ctx.ws.projects)) {
        if (project.error) continue;
        try {
          await postEnded(project);
          if (Date.now() < (nextAt.get(project.id) || 0)) continue;
          nextAt.set(project.id, Date.now() + POLL_MS);
          await pollProject(project);
        } catch (e) {
          console.error(`[pr-review] ${project.id}: ${e.message}`);
        }
      }
    } finally {
      busy = false;
    }
  }

  // (Re)starts the watcher of the open workspace (setWorkspace calls it)
  function watchPrReviews() {
    stopPrReviews();
    timer = setInterval(() => { tick().catch((e) => console.error('[pr-review]', e.message)); }, TICK_MS);
    timer.unref?.();
  }

  function stopPrReviews() {
    if (timer) clearInterval(timer);
    timer = null;
    nextAt.clear();
  }

  // every project's reviews by PR url, read from the state files at most once per CACHE_MS (the PRs screen asks per PR)
  let index = null;
  let indexAt = 0;
  function reviewIndex() {
    if (index && Date.now() - indexAt < CACHE_MS) return index;
    index = new Map();
    indexAt = Date.now();
    let names = [];
    try { names = fs.readdirSync(stateDir()).filter((f) => f.endsWith('.json')); } catch { return index; }
    for (const name of names) {
      for (const [url, r] of Object.entries(readState(name.slice(0, -5)).reviews)) index.set(url, r);
    }
    return index;
  }

  // the PRs screen's record of a PR's review ({ status, score, threshold, costUsd, budgetUsd }), null when none
  function prReviewOf(url) {
    const r = url ? reviewIndex().get(url) : null;
    return r ? { status: r.status, score: r.score, threshold: r.threshold, costUsd: r.costUsd, budgetUsd: r.budgetUsd, runId: r.runId || null } : null;
  }

  return {
    prReviewOf,
    stopPrReviews,
    watchPrReviews,
  };
};
