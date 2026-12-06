// @ts-check
// #331 Plan sign-off (design frame C5b): what the Documents screen chose at a plan's approval gate, and what it
// finished once write-doc's file_issues step (workflows/write-doc.yaml) filed the plan's issues.
// - docs:signoff-choose { runId, choices: { epic: { id } | { title }, stage: 'new' | 'next' | 'none', language } }:
//   kept in <runDir>/plan-signoff.json before the accept (docs.js answerGate); nothing else is written;
// - at file_issues' end (the run's event, whether the screen is open or not) the created issues go under the epic
//   and onto the roadmap (domains/plan-signoff.js placePlanIssues; the project's default workflow for each item;
//   the project's synced epics and platform). A run accepted without choices (another screen, the phone) is left
//   as before: nothing more is done. The result is kept in the same file: { choices, result: { created, epic,
//   stage }, error? };
// - docs:plan-signoff { runId } → that record (waiting for a placement in progress), null when none;
// - docs:place-issues { projectId, runId } → "Put on the roadmap" for issues left out: a new stage, the record kept.
// Simulation (CRAFTORIO_SIMULATION_ONLY or a mock run): no platform call; the mock filer's issue and the epic get
// simulated numbers after the project's highest known one (Backlog and Roadmap), so the screens show them.
const fs = require('fs');
const path = require('path');
const signoff = require('../domains/plan-signoff');
const backlog = require('@craftorio/engine/domains/backlog/backlog');
const projects = require('@craftorio/engine/domains/project/projects');
const roadmaps = require('@craftorio/engine/domains/roadmap/roadmap');
const workspace = require('@craftorio/engine/domains/workspace/workspace');
const simulation = require('@craftorio/engine/engine/simulation');
const Language = require('@craftorio/shared/language');
const RoadmapModel = require('@craftorio/shared/roadmap-model');
const { clientError } = require('@craftorio/engine/service/common');
const schemas = require('@craftorio/engine/service/schemas');

const { args, nullable, OBJECT, PROJECT_ID, RUN_ID, shape, text } = schemas;

const FILE = 'plan-signoff.json';
const SIMULATED_REPO = 'https://github.com/simulated/repository';
const CHOICES = shape({ epic: OBJECT, stage: text(10), language: nullable(text(20)) }, ['epic', 'stage']);

module.exports = (ctx) => {
  const runDir = (runId) => (ctx.runFolder ? ctx.runFolder(runId) : path.join(ctx.ws.runs, path.basename(String(runId))));
  const fileOf = (runId) => path.join(runDir(runId), FILE);
  const read = (runId) => { try { return JSON.parse(fs.readFileSync(fileOf(runId), 'utf8')); } catch { return null; } };
  const write = (runId, record) => { fs.mkdirSync(runDir(runId), { recursive: true }); fs.writeFileSync(fileOf(runId), JSON.stringify(record, null, 2)); return record; };
  const pending = new Map(); // runId → the placement in progress
  const projectOf = (projectId) => { try { return projects.readProject(ctx.ws.projects, projectId); } catch { return null; } };
  const synced = (projectId) => { try { return backlog.readBacklog(ctx.ws.backlog, projectId); } catch { return null; } };

  // the highest issue number the project knows (Backlog, Roadmap): simulated numbers come after it
  function highestNumber(projectId) {
    const fromBacklog = (synced(projectId)?.issues || []).map((i) => Number(i.number) || 0);
    let fromRoadmap = [];
    try { fromRoadmap = roadmaps.readRoadmap(ctx.ws.backlog, projectId).stages.flatMap((s) => (s.items || []).flatMap((x) => RoadmapModel.itemIssues(x).map((i) => Number(i.number) || 0))); } catch { /* none */ }
    return Math.max(0, ...fromBacklog, ...fromRoadmap);
  }

  // the platform write's target: the synced Backlog's platform and repository, else the project's
  function target(projectId, simulated) {
    const data = synced(projectId);
    const proj = projectOf(projectId);
    const repo = data?.repo || proj?.repo || (simulated ? SIMULATED_REPO : null);
    const out = { platform: backlog.platformOf(proj, data?.platform || workspace.readSettings(ctx.ws).backlogPlatform), repo, epics: data?.epics || [] };
    if (!simulated) return out;
    let next = highestNumber(projectId);
    // answers as gh does: a new issue's url, an issue's id
    const exec = async (cli, argv) => (argv[0] === 'issue' && argv[1] === 'create' ? `${repo}/issues/${(next += 1)}\n` : argv.join(' ').includes('--jq .id') ? String(next) : '');
    return { ...out, exec, number: () => (next += 1) };
  }

  async function place(r, filed) {
    const record = read(r.runId);
    if (!record?.choices || record.result) return;
    const { choices } = record;
    const simulated = !!r.mock || simulation.simulationOnly();
    const to = target(r.projectId, simulated);
    let created = (filed || []).filter((i) => i && (i.action || 'created') === 'created');
    if (simulated) created = created.map((i) => { const n = Number(i.number) > 0 ? Number(i.number) : to.number(); return { ...i, number: n, url: `${to.repo}/issues/${n}` }; });
    try {
      const res = await signoff.placePlanIssues({
        roadmapDir: ctx.ws.backlog, projectId: r.projectId, platform: to.platform, repo: to.repo, issues: created,
        epic: choices.epic?.id ? { id: choices.epic.id } : { title: choices.epic?.title || r.inputs?.title || r.inputs?.item },
        epics: to.epics, stage: choices.stage, workflow: projects.projectDefaultWorkflow(projectOf(r.projectId) || {}),
        epicDir: runDir(r.runId), issuesLanguage: choices.language || Language.issuesLanguage(workspace.readSettings(ctx.ws)), ...(to.exec ? { exec: to.exec } : {}),
      });
      write(r.runId, { ...record, result: { created: created.map(({ number, url, title }) => ({ number, url, title })), epic: res.epic, stage: res.stage } });
    } catch (e) {
      console.error('Plan sign-off:', e.message);
      write(r.runId, { ...record, error: e.message });
    }
  }

  function onRunEvent(ev) {
    if (ev?.type !== 'step.finished' || ev.step_id !== 'file_issues') return;
    const r = ctx.active?.get?.(ev.run_id);
    if (!r?.projectId || r.wf?.metadata?.name !== 'write-doc') return;
    const job = place(r, ev.output?.filed).finally(() => pending.delete(r.runId));
    pending.set(r.runId, job);
  }
  ctx.events?.on?.('run:event', onRunEvent);

  return [
    // the sign-off's choices, kept in the run's folder before the accept
    {
      channel: 'docs:signoff-choose',
      method: 'choosePlanSignoff',
      params: ['runId', 'choices'],
      schema: { params: args({ runId: RUN_ID, choices: CHOICES }, ['runId', 'choices']), result: OBJECT },
      fn: ({ runId, choices }) => {
        if (!signoff.STAGES.includes(choices.stage)) throw clientError(`Unknown roadmap stage choice "${choices.stage}".`);
        return write(runId, { choices: { epic: choices.epic, stage: choices.stage, language: choices.language || null } });
      },
    },
    // the sign-off's record: the choices and, once the issues were filed, the issues, their epic and stage
    {
      channel: 'docs:plan-signoff',
      method: 'planSignoff',
      params: ['runId'],
      schema: { params: args({ runId: RUN_ID }, ['runId']), result: nullable(OBJECT) },
      fn: async ({ runId }) => {
        await pending.get(runId);
        return read(runId);
      },
    },
    // "Put on the roadmap": the issues left out at sign-off go into a new stage
    {
      channel: 'docs:place-issues',
      method: 'placePlanOnRoadmap',
      params: ['projectId', 'runId'],
      schema: { params: args({ projectId: PROJECT_ID, runId: RUN_ID }, ['projectId', 'runId']), result: OBJECT },
      fn: ({ projectId, runId }) => {
        const record = read(runId);
        if (!record?.result) throw clientError('The plan\'s issues are not filed yet.');
        if (record.result.stage) return record;
        const stage = signoff.placeOnRoadmap({ roadmapDir: ctx.ws.backlog, projectId, issues: record.result.created, stage: 'new', workflow: projects.projectDefaultWorkflow(projectOf(projectId) || {}) });
        return write(runId, { ...record, choices: { ...record.choices, stage: 'new' }, result: { ...record.result, stage } });
      },
    },
  ];
};
