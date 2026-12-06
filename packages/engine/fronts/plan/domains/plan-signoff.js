// @ts-check
// #331 Plan sign-off: the issues filed from an accepted plan (write-doc's file_issues, workflows/write-doc.yaml) go
// under an epic, as its sub-issues, and onto the Roadmap at the stage chosen at sign-off (the preview is
// fronts/plan/views/docs/docs-signoff.js, design frame C5b).
// placePlanIssues({ roadmapDir, projectId, platform, repo, issues, epic, epics, stage, workflow, epicDir,
//                   issuesLanguage?, exec? }) → { epic, linked, stage: { id, number } | null }:
// - the epic: packages/engine/domains/backlog/epics.js applyEpic (a new one is created, every issue linked to it);
// - stage 'new': a new stage after every existing one (roadmap.propose: the roadmap's state is kept, a running one
//   goes on and the new items wait their turn); 'next': the issues join the next open stage after the current one
//   (RoadmapModel.openStageAfterCurrent, roadmap.saveStages: ids and run states kept), a new stage when there is
//   none; 'none': the roadmap is not touched (nor created). One item per issue, each running `workflow`.
// - no issue filed: nothing is done (no empty epic), { epic: null, linked: [], stage: null };
// - the epic created and a sub-issue link or the roadmap failing: the error carries `epic` (a retry places them
//   without a second epic).
// Used by packages/engine/fronts/plan/channels/plan-signoff.js (file_issues' end, docs:place-issues).
const epics = require('@craftorio/engine/domains/backlog/epics');
const roadmaps = require('@craftorio/engine/domains/roadmap/roadmap');
const RoadmapModel = require('@craftorio/shared/roadmap-model');

const STAGES = ['new', 'next', 'none'];

// The created issues as roadmap items: one per issue, so each step of the plan runs on its own.
const itemsOf = (issues, workflow) => issues.map((i) => ({ workflow, issues: [{ number: i.number, title: i.title, url: i.url }] }));

// Puts the issues on the roadmap; returns the stage's { id, number }.
function placeOnRoadmap({ roadmapDir, projectId, issues, stage, workflow }) {
  const known = issues.map((i) => ({ number: i.number, title: i.title, url: i.url }));
  const before = roadmaps.readRoadmap(roadmapDir, projectId);
  const at = stage === 'next' ? RoadmapModel.openStageAfterCurrent(before) : -1;
  if (at >= 0) {
    const target = before.stages[at];
    const stages = before.stages.map((s, k) => (k === at ? { ...s, items: [...s.items, ...itemsOf(issues, workflow)] } : s));
    const after = roadmaps.saveStages(roadmapDir, projectId, stages, { issues: known });
    const k = after.stages.findIndex((s) => s.id === target.id);
    return { id: target.id, number: RoadmapModel.stageNumber(after, k) };
  }
  const { roadmap } = roadmaps.propose(roadmapDir, projectId, { stages: [{ name: '', items: itemsOf(issues, workflow) }] }, { issues: known });
  const ids = new Set(before.stages.map((s) => s.id));
  const k = roadmap.stages.findIndex((s) => !ids.has(s.id));
  return k < 0 ? null : { id: roadmap.stages[k].id, number: RoadmapModel.stageNumber(roadmap, k) };
}

/**
 * @param {{ roadmapDir: string, projectId: string, platform: string, repo: string, issues?: any[], epic: any,
 *   epics?: any[], stage?: string, workflow: string, epicDir: string, issuesLanguage?: string | null, exec?: any }} args
 */
async function placePlanIssues({ roadmapDir, projectId, platform, repo, issues = [], epic, epics: known = [], stage = 'new', workflow, epicDir, issuesLanguage = null, exec }) {
  if (!STAGES.includes(stage)) throw new Error(`Unknown roadmap stage choice "${stage}".`);
  const filed = (issues || []).filter((i) => i && Number(i.number));
  if (!filed.length) return { epic: null, linked: [], stage: null };
  let res = null;
  try {
    res = await epics.applyEpic({ platform, repo, epic, issues: filed.map((i) => i.number), epics: known, dir: epicDir, issuesLanguage, ...(exec ? { exec } : {}) });
    const placed = stage === 'none' ? null : placeOnRoadmap({ roadmapDir, projectId, issues: filed, stage, workflow });
    return { epic: res.epic, linked: res.linked, stage: placed };
  } catch (e) {
    // applyEpic's own error carries the epic when a link failed after it was created
    /** @type {Error & { epic?: object | null }} */
    const err = e instanceof Error ? e : new Error(String(e));
    throw Object.assign(err, { epic: res?.epic || err.epic || null });
  }
}

module.exports = {
  placeOnRoadmap,
  placePlanIssues,
  STAGES,
};
