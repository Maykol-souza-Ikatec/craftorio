// #807 Stack on a waiting stage: when a roadmap item's run waits for its PR's merge, the owner may stack the
// next stage on it (roadmap.js itemAction 'stack'): each planned item of the next stage records `stacksOn`
// (the waiting item's id), starts from that item's branch (stackBase → inputs.parent_branch / parent_pr,
// service/areas/roadmap.js) and opens its PR against it. The waiting stage then no longer holds the next one
// (stackedStage, read by advance). Refused, with the model's reason (RoadmapModel.allowedActions stack): an
// item that does not wait for a merge, Fork + PR mode (#738 keeps its wait and rebase; the effective mode,
// `modeOf`), a stack of MAX_STACK_DEPTH PRs, a release entry before the next stage. roadmap.js re-exports stackBase.
const {
  allowedActions,
  isFinished,
  isRelease,
  nextStage,
} = require('@craftorio/shared/roadmap-model');
const {
  parentField,
  parentOfItem,
} = require('./roadmap-dependency');
const { withStatus } = require('./roadmap-status');

/** @typedef {import('@craftorio/shared/types').Roadmap} Roadmap */

/**
 * The stack field of a cleaned item: the raw one, else the stored one; '' removes it.
 * @param {any} raw
 * @param {any} old
 * @returns {{ stacksOn?: string }}
 */
function stacksOnField(raw, old) {
  return parentField('stacksOn', raw, old);
}

/**
 * The roadmap with the next stage's planned items stacked on `itemId` (its run waits for its PR's merge,
 * `runOf` as advance's env); throws the model's reason when Stack is refused.
 * @param {Roadmap} r the stored roadmap
 * @param {string} itemId
 * @param {((runId: string) => any) | null} runOf
 * @param {{ modeOf?: ((item: any) => string) | null }} [options] modeOf(item): the item's effective run mode
 */
function stackOn(r, itemId, runOf, { modeOf = null } = {}) {
  const derived = runOf ? withStatus(r, runOf) : r;
  const at = derived.stages.findIndex((s) => !isRelease(s) && s.items.some((x) => x.id === itemId));
  const stage = derived.stages[at];
  const verdict = allowedActions(derived, stage, stage.items.find((x) => x.id === itemId), { modeOf }).stack;
  if (!verdict.allowed) throw new Error(verdict.reason);
  const next = nextStage(derived, at);
  const ids = new Set(next < 0 ? [] : derived.stages[next].items.filter((x) => x.status === 'planned' && !x.runId).map((x) => x.id));
  if (!ids.size) throw new Error('The next stage has no planned item to stack on this one.');
  return { ...r, stages: r.stages.map((s, n) => (n !== next ? s : { ...s, items: s.items.map((x) => (ids.has(x.id) ? { ...x, stacksOn: itemId } : x)) })) };
}

// #524: the run's auto-merge states (the PR monitor's card, engine/run/pr-auto-merge.js) whose merge is about to land
// by itself: requested (the platform merges when its pipeline passes), merged (Craftorio merged, the next read sees it)
const LANDING = ['merged', 'requested'];
/** #524: whether a waiting item's merge is about to land by the run's auto-merge (its PR's `autoMerge`, service/areas/roadmap.js monitorCardOf). */
const mergeLanding = (/** @type {any} */ item) => LANDING.includes(item.pr?.autoMerge?.state);

/**
 * advance (pure, statuses derived): the next stage's index when what is left of stage `at` only waits for
 * merges, so that stage goes on (#807 its items stacked on a waiting one; #423 any of its items: a run waiting for
 * its merge holds neither a slot nor the roadmap, only an item that `dependsOn` it waits, stageStep); else -1.
 * #524: a merge the run's auto-merge is landing holds the stage: the next stage's runs would branch from a base
 * without it, and two PRs green alone could break the base together. #423 stays for a merge a person does.
 * @param {Roadmap} r
 * @param {number} at
 */
function stackedStage(r, at) {
  const left = r.stages[at].items.filter((x) => !isFinished(x));
  if (!left.length || left.some((x) => x.status !== 'waiting_merge' || mergeLanding(x))) return -1;
  let next = nextStage(r, at);
  // #423: a stage already over (all its items finished, e.g. done before a stage was put in front) is passed: the
  // next open one goes on, up to a release entry (nextStage)
  while (next >= 0 && !r.stages[next].disabled && r.stages[next].items.every(isFinished)) next = nextStage(r, next);
  // #423: a disabled next stage (#284) starts nothing: the roadmap does not move into it
  return next >= 0 && r.stages[next].disabled ? -1 : next;
}

/**
 * The base of a stacked item's run: its parent's branch and PR, and whether the parent merged (then the
 * item starts from the project's base as usual). null for an item stacked on nothing.
 * @param {Roadmap} roadmap
 * @param {string} itemId
 * @param {{ runOf: (runId: string) => any }} options runOf(runId) → { branch, merged, prNumber, prUrl } | null (the service's parentRun)
 */
function stackBase(roadmap, itemId, { runOf }) {
  const found = parentOfItem(roadmap, itemId, 'stacksOn', runOf);
  if (!found) return null;
  const { parentId, run } = found;
  return { parentId, branch: run?.branch || null, prNumber: run?.prNumber || null, prUrl: run?.prUrl || null, parentMerged: !!run?.merged };
}

module.exports = {
  stackBase,
  stackedStage,
  stackOn,
  stacksOnField,
};
