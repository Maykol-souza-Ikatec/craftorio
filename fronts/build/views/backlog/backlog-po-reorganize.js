// @ts-check
// Backlog › Product Owner: the "Reorganize the roadmap" answer (#160, a message of mode 'reorganize',
// packages/engine/domains/po/po-reorganize.js), drawn inside the drawer by backlog-po.js (`ctx`: { messages,
// projectId, busy, issueOf, render }).
// It shows the roadmap before (the Backlog's roadmap as the answer first showed, kept per message) and after:
// the held stages (an item that has started: running, waiting, done, failed, parked) stay in place and
// unchanged; the stages holding only planned items take the answer's stages in order, the others go
// (data-change="removed"); each item says whether it is merged, moved or unchanged, and a merged item the
// workflow it keeps and why. Apply sends the arrangement (`arrangementOf`: a group that is exactly one planned
// item keeps its id, a merge is a new item, the k-th stage takes the k-th planned stage's id) to
// api.reorganizeRoadmap in one save, then a toast with Undo (api.undoRoadmap, as backlog-roadmap.js undoToast);
// "Restore an earlier version" also has it. Nothing planned: only the note (backlog-po.js leaves out the
// message's own text then), no Apply; an answer without a valid group: nothing beyond the message.
// Apply sends `seen` (the planned items the Product Owner read, the answer's): the engine refuses it when one
// was planned since. One Apply at a time per message (`pending`, a double click sends one).
// #161: prioritizedHtml draws the Product Owner's plan of the prioritized queue (mode 'prioritized') the same
// way, its new items added (data-change="added"), Apply → api.applyPrioritized; every item names its workflow
// (data-testid="po-reorganize-item-workflow").
// Uses app.js globals (esc, t, errMsg, state) and window.RoadmapModel, window.StatusPill, window.BacklogPoOptions.
/* global api */
(() => {
  const snapshots = new Map(); // message ts → the roadmap's stages when the answer was first drawn
  const applied = new Map(); // message ts → the edit its Apply made (Undo in the toast)
  const notes = new Map(); // message ts → { text, error }
  const actions = () => window.BacklogActions;
  const keyOf = (msg) => String(msg?.ts || '');
  const refs = (x) => window.RoadmapModel.itemIssues(x);
  const stagesOf = (roadmap) => (roadmap?.stages || []).filter((s) => !window.RoadmapModel.isRelease(s));
  // what a reorganization may change: the engine's and the Product Owner's rule (#349: one copy)
  const isPlanned = (x, s) => window.RoadmapModel.reorganizable(x, s);
  // the places the answer's stages take, as the engine places them (RoadmapModel.reorganizeLayout)
  const layout = (stages, count) => window.RoadmapModel.reorganizeLayout(stages, count);
  const pending = new Set(); // the message ts whose Apply is on its way
  // the screen still shows the project the answer was applied on (as backlog-roadmap.js undoToast)
  const sameProject = (ctx) => actions()?.projectId?.() === ctx.projectId;

  function before(msg) {
    const key = keyOf(msg);
    if (!snapshots.has(key)) snapshots.set(key, JSON.parse(JSON.stringify(stagesOf(actions()?.data()?.roadmap))));
    return snapshots.get(key);
  }

  // the answer's groups by stage, in order: [[group, ...], ...]
  function wantedStages(groups) {
    const order = [...new Set(groups.map((g) => g.stage))].sort((a, b) => a - b);
    return order.map((n) => groups.filter((g) => g.stage === n));
  }

  /**
   * The arrangement roadmap:reorganize takes, from the stages before and the answer's groups; `seen`: the
   * planned items the Product Owner read (the answer's `seen`; an older answer: the ones drawn), so the
   * engine refuses it when one was planned since.
   */
  function arrangementOf(stages, groups, seen = null) {
    const wanted = wantedStages(groups);
    const slots = layout(stages, wanted.length).filter((e) => e.stage && e.wanted >= 0).map((e) => e.stage);
    return {
      seen: Array.isArray(seen) ? seen : stages.flatMap((s) => (s.items || []).filter((x) => isPlanned(x, s)).map((x) => x.id)),
      stages: wanted.map((list, k) => ({
        ...(slots[k] ? { id: slots[k].id, name: slots[k].name || '' } : { name: list[0].name || '' }),
        items: list.map((g) => ({
          ...(g.itemId ? { id: g.itemId } : {}), workflow: g.workflow, issues: g.issues, reason: g.reason || '',
          ...(g.inputs && Object.keys(g.inputs).length ? { inputs: g.inputs } : {}),
        })),
      })),
    };
  }

  const titleOf = (n, stages, ctx) => ctx.issueOf?.(n)?.title || stages.flatMap((s) => s.items || []).flatMap(refs).find((i) => i.number === n)?.title || '';
  const issueLine = (n, stages, ctx) => `<span class="po-reorg-issue" title="${esc(`#${n} ${titleOf(n, stages, ctx)}`)}"><span class="mono muted">#${n}</span> ${esc(titleOf(n, stages, ctx))}</span>`;
  const statusBadge = (status) => `<span class="badge">${esc(window.StatusPill.statusLabel(status || 'planned'))}</span>`;
  const workflowName = (file) => window.BacklogPoOptions.workflowTitle((state.workflows || []).find((w) => w.file === file) || null, file, state.workflows);

  // #161: each item names its workflow (po-reorganize-item-workflow)
  const workflowHtml = (name) => `<span class="muted small" data-testid="po-reorganize-item-workflow">${esc(name)}</span>`;
  function itemHtml(x, stages, ctx, change = '') {
    return `<div class="po-reorg-item" data-testid="po-reorganize-item" data-status="${esc(x.status || 'planned')}"${change ? ` data-change="${change}"` : ''}>
      ${statusBadge(x.status)}${change && change !== 'unchanged' ? ` <span class="badge">${t(`backlog_po_reorganize.${change}`)}</span>` : ''}
      ${workflowHtml(workflowName(x.workflow))}${refs(x).map((i) => issueLine(i.number, stages, ctx)).join('')}</div>`;
  }
  const stageHtml = (n, s, body, change = '') => `<div class="po-reorg-stage" data-testid="po-reorganize-stage"${change ? ` data-change="${change}"` : ''}>
      <div class="sup-h">${t('backlog_po_reorganize.stage', { n })}${s?.name ? ` · ${esc(s.name)}` : ''}${change === 'removed' ? ` <span class="badge">${t('backlog_po_reorganize.removed')}</span>` : ''}</div>${body}</div>`;

  function groupHtml(g, slot, stages, ctx) {
    const home = stages.findIndex((s) => (s.items || []).some((x) => x.id === g.itemId));
    const change = !g.itemId ? 'merged' : slot && stages[home]?.id === slot.id ? 'unchanged' : 'moved';
    const kept = g.workflowReason ? `<div class="small" data-testid="po-reorganize-workflow">${t('backlog_po_reorganize.keeps_workflow', { workflow: esc(workflowName(g.workflow)) })} <span class="muted">${esc(g.workflowReason)}</span></div>` : '';
    return `<div class="po-reorg-item" data-testid="po-reorganize-item" data-status="planned" data-change="${change}">
      ${statusBadge('planned')}${change !== 'unchanged' ? ` <span class="badge">${t(`backlog_po_reorganize.${change}`)}</span>` : ''}
      ${workflowHtml(workflowName(g.workflow))}${g.issues.map((n) => issueLine(n, stages, ctx)).join('')}${kept}</div>`;
  }

  function afterHtml(stages, groups, left, ctx) {
    const wanted = wantedStages(groups);
    const out = layout(stages, wanted.length).map((e) => {
      if (e.held) return [e.stage, (e.stage.items || []).filter((x) => !isPlanned(x, e.stage)).map((x) => itemHtml(x, stages, ctx, 'unchanged')).join(''), ''];
      if (e.removed) return [e.stage, '', 'removed'];
      const list = wanted[e.wanted];
      return [e.stage || { name: list[0].name }, list.map((g) => groupHtml(g, e.stage || null, stages, ctx)).join(''), ''];
    });
    let n = 0;
    const html = out.map(([s, body, change]) => stageHtml(change === 'removed' ? '–' : ++n, s, body, change)).join('');
    const goes = left.length ? `<div class="po-reorg-left" data-change="removed"><span class="muted small">${t('backlog_po_reorganize.leaves_the_roadmap')}</span>${left.map((x) => issueLine(x, stages, ctx)).join('')}</div>` : '';
    return html + goes;
  }

  /** The proposal of a reorganize message (see the header); #161: a 'prioritized' one's plan (prioritizedHtml). */
  function html(msg, m, ctx) {
    if (msg?.mode === 'prioritized') return prioritizedHtml(msg, m, ctx);
    const a = msg?.answer;
    if (!a) return '';
    if (a.nothingPlanned) return `<p class="small muted" data-testid="po-reorganize-empty">${t('backlog_po_reorganize.nothing_planned')}</p>`;
    if (!a.groups?.length) return ''; // no valid group: the message's text (and its invalid note) say why
    const stages = before(msg);
    const done = applied.has(keyOf(msg));
    const note = notes.get(keyOf(msg));
    const off = ctx.busy || done || pending.has(keyOf(msg)) ? ' disabled' : '';
    const beforeHtml = stages.map((s, k) => stageHtml(k + 1, s, (s.items || []).map((x) => itemHtml(x, stages, ctx)).join(''))).join('');
    const warnings = a.groups.flatMap((g) => g.warnings || []);
    return `<div class="po-sec po-reorg" data-testid="po-reorganize" data-reorganize="${m}">
      <div class="po-reorg-cols">
        <div class="po-reorg-col" data-testid="po-reorganize-before"><div class="sup-h">${t('backlog_po_reorganize.before')}</div>${beforeHtml}</div>
        <div class="po-reorg-col" data-testid="po-reorganize-after"><div class="sup-h">${t('backlog_po_reorganize.after')}</div>${afterHtml(stages, a.groups, a.left || [], ctx)}</div>
      </div>
      ${warnings.length ? `<div class="callout warn small">${warnings.map((w) => `<div>${esc(w)}</div>`).join('')}</div>` : ''}
      <div class="row"><button class="btn sm primary" type="button" data-testid="po-reorganize-apply" data-reorganize-apply${off}>${t('backlog_po_reorganize.apply')}</button>
        ${done ? `<span class="badge">${t('backlog_po_reorganize.applied')}</span>` : ''}${note ? `<span class="small ${note.error ? 'error' : 'muted'}">${esc(note.text)}</span>` : ''}</div>
    </div>`;
  }

  async function apply(ctx, msg) {
    const key = keyOf(msg);
    pending.add(key);
    ctx.render();
    try {
      const out = await api.reorganizeRoadmap(ctx.projectId, arrangementOf(before(msg), msg.answer.groups, msg.answer.seen));
      applied.set(key, out?.edit || {});
      notes.delete(key);
      if (sameProject(ctx)) actions().showRoadmap(out);
      const run = async () => {
        const back = await api.undoRoadmap(ctx.projectId, out.edit.id);
        applied.delete(key);
        if (!sameProject(ctx)) return; // the screen moved to another project meanwhile: its data stays, the undo was done
        actions().showRoadmap(back);
        ctx.render();
      };
      window.showToast?.(t('backlog_po_reorganize.roadmap_reorganized'), '', null, null, out?.edit?.id ? { action: { label: t('common.undo'), run } } : {});
    } catch (e) {
      notes.set(key, { text: errMsg(e), error: true });
    }
    pending.delete(key);
    ctx.render();
  }

  // ---- #161: the plan of the prioritized queue (a message of mode 'prioritized', po-prioritized.js) ----
  // The roadmap before, then after: every stage as it is, the plan's new items added where it puts them
  // (data-change="added"; past the last stage, new stages at the end). Apply sends the groups to
  // api.applyPrioritized: each one an item, its issues leave the queue.
  const label = (k) => window.RoadmapModel.keyLabel(String(k));
  const plannedLine = (k, title) => `<span class="po-reorg-issue" title="${esc(`${label(k)} ${title}`)}"><span class="mono muted">${esc(label(k))}</span> ${esc(title)}</span>`;
  function plannedGroupHtml(g) {
    return `<div class="po-reorg-item" data-testid="po-reorganize-item" data-status="planned" data-change="added">
      ${statusBadge('planned')} <span class="badge">${t('backlog_po_reorganize.added')}</span>
      ${workflowHtml(g.workflowName || workflowName(g.workflow))}${g.issues.map((k, i) => plannedLine(k, g.titles?.[i] || '')).join('')}</div>`;
  }
  function prioritizedHtml(msg, m, ctx) {
    const a = msg?.answer;
    if (!a?.groups?.length) return '';
    const stages = before(msg);
    const key = keyOf(msg);
    const done = applied.has(key);
    const note = notes.get(key);
    const off = ctx.busy || done || pending.has(key) ? ' disabled' : '';
    const count = Math.max(stages.length, ...a.groups.map((g) => g.stage));
    const beforeHtml = stages.map((s, k) => stageHtml(k + 1, s, (s.items || []).map((x) => itemHtml(x, stages, ctx)).join(''))).join('');
    const afterHtml = Array.from({ length: count }, (_, k) => {
      const s = stages[k] || { name: '' };
      const held = (s.items || []).map((x) => itemHtml(x, stages, ctx, 'unchanged')).join('');
      return stageHtml(k + 1, s, held + a.groups.filter((g) => g.stage === k + 1).map(plannedGroupHtml).join(''));
    }).join('');
    return `<div class="po-sec po-reorg" data-testid="po-reorganize" data-prioritized="${m}">
      <div class="po-reorg-cols">
        <div class="po-reorg-col" data-testid="po-reorganize-before"><div class="sup-h">${t('backlog_po_reorganize.before')}</div>${beforeHtml || `<p class="small muted">${t('backlog_po_reorganize.empty_roadmap')}</p>`}</div>
        <div class="po-reorg-col" data-testid="po-reorganize-after"><div class="sup-h">${t('backlog_po_reorganize.after')}</div>${afterHtml}</div>
      </div>
      <div class="row"><button class="btn sm primary" type="button" data-testid="po-reorganize-apply" data-prioritized-apply${off}>${t('backlog_po_reorganize.apply')}</button>
        ${done ? `<span class="badge">${t('backlog_po_reorganize.applied')}</span>` : ''}${note ? `<span class="small ${note.error ? 'error' : 'muted'}">${esc(note.text)}</span>` : ''}</div>
    </div>`;
  }

  async function applyPrioritized(ctx, msg) {
    const key = keyOf(msg);
    pending.add(key);
    ctx.render();
    try {
      const groups = msg.answer.groups.map((g) => ({ issues: g.issues, stage: g.stage, reason: g.reason || '' }));
      await api.applyPrioritized(ctx.projectId, groups);
      applied.set(key, {});
      notes.delete(key);
      window.showToast?.(t('backlog_po_reorganize.prioritized_planned', { n: groups.reduce((n, g) => n + g.issues.length, 0) }));
      if (sameProject(ctx)) {
        await window.refreshBacklog?.();
        actions().showRoadmap();
      }
    } catch (e) {
      notes.set(key, { text: errMsg(e), error: true });
    }
    pending.delete(key);
    ctx.render();
  }

  /** The Apply button's click; true when it was one. */
  function onClick(e, ctx) {
    const b = e.target.closest('[data-reorganize-apply], [data-prioritized-apply]');
    if (!b) return false;
    const msg = ctx.messages[Number(b.closest('[data-msg]')?.dataset.msg)];
    if (!msg?.answer?.groups?.length || ctx.busy || applied.has(keyOf(msg)) || pending.has(keyOf(msg))) return true;
    if (b.hasAttribute('data-prioritized-apply')) applyPrioritized(ctx, msg);
    else apply(ctx, msg);
    return true;
  }

  // the drawer's "Reorganize the roadmap" suggestion, once the roadmap has stages; its pill asks in mode 'reorganize'
  const SUGGESTION = 'backlog_po.suggest_reorganize_the_roadmap';
  const suggestions = () => (actions()?.data?.()?.roadmap?.stages?.length ? [SUGGESTION] : []);
  const askMode = (key) => (key === SUGGESTION ? 'reorganize' : null);
  // nothing planned: the note says it, the message's own text is left out
  const hidesText = (msg) => msg?.mode === 'reorganize' && !!msg.answer?.nothingPlanned;

  // #161: the Quality and Security tabs' "Plan with the Product Owner (n)" (po-queue.js): the drawer opens on that
  // project and the Product Owner plans its prioritized queue (refactor:planPrioritized); its plan is the last answer
  // a turn on that project, shown as working in the drawer (busy, the pending line); false when one already runs
  async function turn(projectId, pending, call) {
    const { loadHistory, open, po, render } = window.BacklogPO.turnHooks();
    actions()?.focusProject(projectId);
    await open();
    if (po.busy) return false;
    Object.assign(po, { busy: true, pending, error: null, since: Date.now() });
    render({ scroll: 'end' });
    const ok = await call().then(() => true, (e) => {
      po.error = errMsg(e);
      return false;
    });
    Object.assign(po, { busy: false, pending: null });
    await loadHistory(projectId);
    render({ scroll: 'end' });
    return ok;
  }
  window.Actions?.register('planPrioritized', (projectId) => turn(projectId, t('backlog_po.planning_prioritized'), () => api.planPrioritized(projectId)));

  window.BacklogPoReorganize = {
    arrangementOf,
    askMode,
    hidesText,
    html,
    onClick,
    prioritizedHtml,
    suggestions,
  };
})();
