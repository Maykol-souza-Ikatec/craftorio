// @ts-check
// #161: the Product Owner's turn on the prioritized queue (the Quality and Security tabs' "Create issue and
// prioritize", queued by packages/engine/fronts/analyser/channels/refactor.js while Settings › prioritizeMode is
// 'productOwner'). One turn reads the queued issues with the current roadmap and answers how they join it: groups
// (one roadmap item, one run each), the stage of each (parallel when files do not cross) and, by the engine, each
// one's workflow (Security for security findings, Refactor for quality ones). The drawer shows the plan before
// Apply as #160's proposal does (fronts/build/views/backlog/backlog-po-reorganize.js); Apply sends it to
// refactor:applyPrioritized. Pure: no model call here (product-owner.js planPrioritized runs the turn).
// - prompt({ queue, roadmap }): the request: the roadmap stage by stage, then each queued issue (#n, title,
//   where it comes from, its files).
// - normalize(raw, { queue, roadmap }): the answer kept to the queue: an issue outside it is dropped, a queued one
//   the answer forgot gets a group of its own, a group never mixes security and quality findings, the workflow
//   follows the source (the model's is ignored), `stage` 1-based on the roadmap's stages (past the last one: a new
//   stage at the end), never before refactor-cadence.js placeRefactor's earliest stage (no finished, disabled or
//   release stage, after every stage it clashes with) nor in a stage with a group whose files cross it.
// - mock({ queue, roadmap }): the simulated answer: the issues of one source whose files cross (the manifest and
//   lock file count here: dependency upgrades merge into one item) grouped, every group in stage 1 (normalize places it).
// - estimate({ usage, count }): the turn's estimate from the Product Owner's past real turns (oracle-architecture.js
//   estimateCost over its usage lines), null figures without any.
// - autoPlanDue({ queue, now, quietMs }): whether the Product Owner plans the queue by itself (no new issue for quietMs).

const { estimateCost } = require('../oracle/oracle-architecture');
const { placeRefactor } = require('../refactor/refactor-cadence');
const {
  isFinished,
  isRelease,
  issueKey,
  issueKeyOf,
  keyLabel,
} = require('@craftorio/shared/roadmap-model');
const { itemIssues } = require('../backlog/issues');

const WORKFLOWS = Object.freeze({
  quality: { workflow: 'refactor.yaml', workflowName: 'Refactor' },
  security: { workflow: 'security.yaml', workflowName: 'Security' },
});
// the quiet time after the last prioritized issue past which the Product Owner plans the queue by itself
const AUTO_PLAN_QUIET_MS = 5 * 60e3;

const sourceOf = (e) => (e?.source === 'security' ? 'security' : 'quality');
const keyOfEntry = (e) => issueKey({ number: Number(e.number), ...(e.local ? { local: true } : {}) });
const filesOfEntry = (e) => (e?.files || []).map((f) => (typeof f === 'string' ? f : f?.path || '')).filter(Boolean);
const unique = (list) => [...new Set(list)];

// a group: its issues (#207: "L-<n>" a local issue), its 1-based stage, a one-line reason; no workflow (the engine picks it)
const GROUP = {
  type: 'object', required: ['issues', 'stage', 'reason'],
  properties: { name: { type: 'string' }, issues: { type: 'array', items: { type: ['integer', 'string'] } }, stage: { type: 'integer' }, reason: { type: 'string' } },
};
const SCHEMA = { type: 'object', required: ['summary', 'groups'], properties: { summary: { type: 'string' }, groups: { type: 'array', items: GROUP } } };

const RULES = [
  'You are the Product Owner of this project. The owner prioritized the issues listed under "Prioritized issues waiting for you" (findings of the Quality and Security tabs): plan how they join the roadmap. You plan no other issue and never start a run.',
  'Group issues that belong together into one group: a group is one roadmap item, one run (several dependency upgrades touching the same manifest and lock file are one group). Never mix a security finding and a quality finding in one group.',
  'Give each group its `issues`, its `stage` and a one-line `reason`. `stage` numbers the roadmap\'s stages as listed (1 for the first); a number past the last one creates new stages at the end. Never put a group in a finished stage; groups whose files cross go in different stages, the others may share one (they run in parallel).',
  'The workflow is not yours to choose: security findings run on the Security workflow, quality findings on the Refactor workflow.',
].join('\n');

/** The turn's request (see the header). */
function prompt({ queue, roadmap }) {
  const stages = (roadmap?.stages || []).map((s, k) => [
    `### Stage ${k + 1}${s.name ? ` "${s.name}"` : ''}${s.disabled ? ' (disabled)' : ''}`,
    ...(s.items || []).map((x) => `- ${x.status || 'planned'} · \`${x.workflow || ''}\` · ${itemIssues(x).map((i) => keyLabel(issueKey(i))).join(', ')}${(x.files || []).length ? ` · files: ${filesOfEntry(x).join(', ')}` : ''}`),
  ].join('\n'));
  const issues = (queue || []).map((e) => `- ${keyLabel(keyOfEntry(e))} ${e.title || ''} · ${sourceOf(e)} finding · files: ${filesOfEntry(e).join(', ') || '(none named)'}`);
  return [
    `## The roadmap (${roadmap?.state || 'planned'})\n${stages.join('\n\n') || '(empty)'}`,
    `## Prioritized issues waiting for you\n${issues.join('\n') || '(none)'}`,
  ].join('\n\n');
}

// the roadmap with the groups placed so far, as items carrying their files (placeRefactor reads them)
const withGroup = (stages, at, group) => {
  const item = { id: `prioritized-${at}-${group.issues.join('-')}`, status: 'planned', files: group.files };
  return at < stages.length ? stages.map((s, n) => (n === at ? { ...s, items: [...(s.items || []), item] } : s)) : [...stages, { name: group.name, items: [item] }];
};
// a stage no group joins: disabled, a release entry, or every item of it finished
const closed = (s) => !!s.disabled || isRelease(s) || ((s.items || []).length > 0 && (s.items || []).every(isFinished));

/** The answer kept to the queue (see the header). */
function normalize(raw, { queue, roadmap }) {
  const entries = queue || [];
  const refs = entries.map((e) => ({ number: Number(e.number), ...(e.local ? { local: true } : {}) }));
  const byKey = new Map(entries.map((e) => [keyOfEntry(e), e]));
  const left = new Set(byKey.keys());
  const asked = [];
  (Array.isArray(raw?.groups) ? raw.groups : []).forEach((g, k) => {
    const keys = unique((Array.isArray(g?.issues) ? g.issues : []).map((v) => issueKeyOf(v, { issues: refs }))).filter((n) => left.delete(n));
    // one source per group: a mixed one splits
    for (const source of ['security', 'quality']) {
      const mine = keys.filter((n) => sourceOf(byKey.get(n)) === source);
      if (mine.length) asked.push({ name: String(g.name || '').trim(), keys: mine, stage: Number.isInteger(g.stage) && g.stage > 0 ? g.stage : k + 1, reason: String(g.reason || '').trim() });
    }
  });
  for (const n of left) asked.push({ name: '', keys: [n], stage: 1, reason: 'Not grouped by the Product Owner: planned on its own.' });
  let stages = (roadmap?.stages || []).map((s) => ({ ...s, items: s.items || [] }));
  const groups = asked.sort((a, b) => a.stage - b.stage).map((g) => {
    const first = byKey.get(g.keys[0]);
    const source = sourceOf(first);
    const files = unique(g.keys.flatMap((n) => filesOfEntry(byKey.get(n))));
    const on = WORKFLOWS[source];
    let at = Math.max(g.stage - 1, placeRefactor({ roadmap: { stages }, files }).stage);
    // placeRefactor: after every stage holding a group (or an item) whose files cross it
    while (at < stages.length && closed(stages[at])) at++;
    const group = { name: g.name || (g.keys.length > 1 ? `${on.workflowName}: ${g.keys.length} issues` : first.title || keyLabel(g.keys[0])), issues: g.keys, titles: g.keys.map((n) => byKey.get(n).title || ''), workflow: on.workflow, workflowName: on.workflowName, source, stage: at + 1, files, reason: g.reason };
    stages = withGroup(stages, at, group);
    return group;
  });
  return { summary: String(raw?.summary || '').trim(), groups };
}

/** The simulated answer (see the header), in the shape the model answers. */
function mock({ queue }) {
  const entries = queue || [];
  const bins = [];
  for (const e of entries) {
    const files = filesOfEntry(e);
    const into = bins.find((b) => b.source === sourceOf(e) && b.files.some((f) => files.includes(f)));
    if (into) Object.assign(into, { issues: [...into.issues, keyOfEntry(e)], files: unique([...into.files, ...files]) });
    else bins.push({ source: sourceOf(e), issues: [keyOfEntry(e)], files });
  }
  const groups = bins.map((b) => ({ issues: b.issues, stage: 1, reason: b.issues.length > 1 ? 'Simulated: these issues change the same files, one run.' : 'Simulated: its files cross no other prioritized issue.' }));
  return { summary: `Simulated: ${entries.length} prioritized issue(s) planned as ${groups.length} item(s).`, groups };
}

/** The turn's estimate for `count` queued issues (see the header): { count, usd, tokens }. */
function estimate({ usage, count }) {
  const lines = (usage || []).filter((u) => u && u.model !== 'simulated').map((u) => ({ date: u.ts, costUsd: u.costUsd, tokens: u.tokens }));
  const e = estimateCost(lines);
  return { count: Number(count) || 0, usd: e?.usd ?? null, tokens: e?.tokens ?? null };
}

/** Whether the Product Owner plans the queue by itself (see the header). */
function autoPlanDue({ queue, now = Date.now(), quietMs = AUTO_PLAN_QUIET_MS }) {
  const times = (queue || []).map((e) => Date.parse(e?.prioritizedAt || '')).filter(Number.isFinite);
  if (!times.length) return false;
  const at = typeof now === 'string' ? Date.parse(now) : Number(now);
  return at - Math.max(...times) >= quietMs;
}

const TURN = {
  skills: ['backlog-product-owner'], rules: RULES, schema: SCHEMA, stepId: 'product-owner-prioritized',
  fallback: (prose) => ({ summary: prose, groups: [] }),
};

/**
 * The Product Owner's turn on the queue (product-owner.js planPrioritized gives its helpers in `po`): `mock` the
 * simulated answer (no model call, no cost), else one real turn under the budget; the plan recorded in the
 * conversation (mode 'prioritized': the drawer shows it with Apply). → { plan, message, messages }
 */
async function plan(o, po) {
  const { backlogDir, projectId, queue, roadmap, mock: simulated } = o;
  /** @type {Record<string, any>} */
  let turn = { raw: null, costUsd: 0, model: 'simulated', invalid: null };
  if (simulated) turn.raw = mock({ queue });
  else {
    po.checkBudget(o.budget);
    turn = await po.callAgent({ mode: 'prioritized', report: prompt({ queue, roadmap }), folder: o.folder, agent: o.agent, skillsDirs: o.skillsDirs, resolveCommand: o.resolveCommand, language: o.language ?? null });
    po.recordUsage(backlogDir, { projectId, model: turn.model, tokens: turn.tokens, costUsd: turn.costUsd, sessionId: turn.sessionId });
  }
  const result = normalize(turn.raw, { queue, roadmap });
  const message = po.appendMessage(backlogDir, projectId, { role: 'po', mode: 'prioritized', text: result.summary, answer: result, model: turn.model, costUsd: turn.costUsd, ...(turn.invalid ? { invalid: turn.invalid } : {}) });
  return { plan: result, message, messages: po.readConversation(backlogDir, projectId) };
}

// what product-owner.js exports for #161 (`po` its helpers, as plan takes them)
const poExports = (po) => ({ normalizePrioritizedPlan: normalize, planPrioritized: (o) => plan(o, po), prioritizedAutoPlanDue: autoPlanDue, prioritizedPlanEstimate: estimate, prioritizedPlanPrompt: prompt });

module.exports = {
  AUTO_PLAN_QUIET_MS,
  autoPlanDue,
  estimate,
  mock,
  normalize,
  plan,
  poExports,
  prompt,
  SCHEMA,
  TURN,
  WORKFLOWS,
};
