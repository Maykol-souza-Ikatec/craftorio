// @ts-check
// Documents screen (#331, views/docs/docs.js): a plan's sign-off (design frame C5b). Before the click, at the plan's
// approval gate: the issues the accept will create (one per numbered step of `## Order of work`, the PT translation's
// steps giving the Portuguese titles; a step that already names an issue files none; a plan without numbered steps
// files one issue named after the item), their labels, the issues' language chosen right there, the epic they go under
// (the intent's existing epic first, else "new epic: <title>") and the roadmap stage (a new stage, the next open stage,
// or not on the roadmap now), with the accept's label naming the count and following the stage. After the accept: the
// issues created with their numbers, the epic's link, "In stage K of the Roadmap" and Open the Roadmap, or Put on the
// roadmap when they were left out (docs:plan-signoff, polled until write-doc's file_issues filed them; kept for the
// session only).
// Pure part (Node and page): suggestEpic({ item, epics }), preview({ issues, language, epic, stage, roadmap }),
// done({ created, epic, stage }), steps({ source, translation, title }) (fronts/plan/test/docs-signoff-331.test.js).
// Page part: create(ctx) → { html(o), acceptLabel(o), choose(o), feedback(o, choice), click(el) }; ctx: { docs, render, error, showView }.
// The engine side: packages/engine/fronts/plan/channels/plan-signoff.js (docs:signoff-choose, docs:plan-signoff,
// docs:place-issues). Uses app.js globals (esc, t), DocModel and RoadmapModel. Browser: window.DocsSignoff.
(function (root) {
  'use strict';

  const g = root;
  const ORDER = ['## Order of work', '## Ordem do trabalho'];
  const DEFAULT_LABELS = ['enhancement'];
  const LANGS = [['en', 'docs.signoff_lang_en'], ['pt-BR', 'docs.signoff_lang_pt']];
  const POLL_MS = 1500;

  // ---- pure part ---------------------------------------------------------------------------------

  // the numbered steps (`1. …`, top level) of `## Order of work` (the rule of record-docs-step.js orderSteps)
  function orderSteps(text) {
    const lines = String(text ?? '').split('\n');
    const at = lines.findIndex((l) => ORDER.includes(l.trim()));
    if (at < 0) return [];
    const out = [];
    for (let i = at + 1; i < lines.length && !/^#{1,2}\s/.test(lines[i]); i += 1) {
      const m = /^(\d+)[.)]\s+(.+?)\s*$/.exec(lines[i]);
      if (m) out.push(m[2].replace(/\.$/, ''));
    }
    return out;
  }

  // the plan's issues: [{ titles: { en, 'pt-BR' }, labels, skip? }]; a step naming an issue (#n) files none
  function steps({ source, translation, title }) {
    const en = orderSteps(source);
    const pt = orderSteps(translation);
    if (!en.length) return [{ titles: { en: title, 'pt-BR': title }, labels: DEFAULT_LABELS }];
    return en.map((s, k) => {
      const ref = /#\d+\b/.exec(s);
      return { titles: { en: s, 'pt-BR': pt[k] || s }, labels: DEFAULT_LABELS, ...(ref ? { skip: t('docs.signoff_already', { ref: ref[0] }) } : {}) };
    });
  }

  // the epic the plan's issues go under: the intent's existing epic first, else a new one named after the item
  function suggestEpic({ item, epics }) {
    const ref = item?.issue ? g.DocModel.issueRef(item.issue) : null;
    const list = epics || [];
    const found = [ref?.epic?.number, ref?.number].map(Number).filter(Boolean).map((n) => list.find((e) => Number(e.number) === n)).find(Boolean);
    if (found) return { isNew: false, id: found.id || `#${found.number}`, number: Number(found.number), title: found.title, url: found.url };
    return { isNew: true, title: item?.title || item?.item || '' };
  }

  const epicRef = (e) => `#${e.number} · ${e.title}`; // i18n-ignore

  // the roadmap's stage options: a new stage, the next open stage after the current one (when there is one), none
  function stageOptions(roadmap, stage) {
    const M = g.RoadmapModel;
    const map = roadmap || { stages: [] };
    // an empty array of the roadmap's own realm (the caller's: a test's vm sandbox compares it with its own arrays)
    const opts = Array.isArray(map.stages) ? map.stages.slice(0, 0) : [];
    opts.push({ id: 'new', label: t('docs.signoff_stage_new', { n: M.stageCount(map) + 1 }) });
    const next = M.openStageAfterCurrent(map);
    if (next >= 0) opts.push({ id: 'next', label: t('docs.signoff_stage_next', { n: M.stageNumber(map, next) }) });
    opts.push({ id: 'none', label: t('docs.signoff_stage_none') });
    return opts.map((o) => ({ ...o, on: o.id === stage }));
  }

  function acceptText(count, stage) {
    if (!count) return t('docs.signoff_accept');
    return t(stage === 'none' ? 'docs.signoff_accept_create' : 'docs.signoff_accept_roadmap', { count });
  }

  function preview({ issues, language, epic, stage, roadmap }) {
    const rows = (issues || []).map((s) => ({ title: s.titles?.[language] || s.titles?.en || '', labels: s.labels || [], skipped: !!s.skip, skip: s.skip || '' }));
    const count = rows.filter((r) => !r.skipped).length;
    const running = roadmap?.state === 'running';
    let stageNote = t('docs.signoff_note_none');
    if (stage !== 'none') stageNote = running ? t('docs.signoff_note_running') : t('docs.signoff_note_stage');
    return {
      count,
      rows,
      epicLabel: epic?.isNew === false ? epicRef(epic) : t('docs.signoff_epic_new', { title: epic?.title || '' }),
      stageOptions: stageOptions(roadmap, stage),
      stageNote,
      acceptLabel: acceptText(count, stage),
    };
  }

  function done({ created, epic, stage }) {
    return {
      rows: (created || []).map((c) => ({ ref: `#${c.number}`, title: c.title || '', url: c.url || '' })),
      epicLabel: epic ? epicRef(epic) : '',
      epicUrl: epic?.url || '',
      where: stage ? t('docs.signoff_where', { n: stage.number }) : null,
      action: stage ? { id: 'open-roadmap', label: t('docs.signoff_open_roadmap') } : { id: 'put-on-roadmap', label: t('docs.signoff_put_on_roadmap') },
    };
  }

  // ---- page part ---------------------------------------------------------------------------------

  const labelsHtml = (labels) => labels.map((l) => `<span class="badge" data-testid="signoff-issue-label">${esc(l)}</span>`).join(''); // i18n-ignore
  const group = (testid, aria, opts, attr) => `<div class="seg" role="group" data-testid="${testid}" aria-label="${esc(aria)}">${opts.map((o) => `
    <button type="button" class="${o.on ? 'active' : ''}" aria-pressed="${o.on ? 'true' : 'false'}" ${attr}="${esc(o.id)}">${esc(o.label)}</button>`).join('')}</div>`; // i18n-ignore

  function previewHtml(v, s) {
    const langs = LANGS.map(([id, key]) => ({ id, label: t(key), on: id === s.language }));
    return `
      <section class="docs-plan-signoff" data-testid="signoff-preview" aria-label="${esc(t('docs.signoff_title'))}">
        <div class="docs-plan-signoff-head"><b>${t('docs.signoff_title')}</b><span class="muted small">${t('docs.signoff_help')}</span></div>
        <div class="row docs-plan-signoff-line"><span class="muted small">${t('docs.signoff_write_in')}</span>${group('signoff-language', t('docs.signoff_language'), langs, 'data-docs-signoff-lang')}</div>
        <div class="row docs-plan-signoff-line"><span class="muted small">${t('docs.signoff_epic')}</span><b data-testid="signoff-epic" title="${esc(v.epicLabel)}">${esc(v.epicLabel)}</b>
          <span class="muted small">· ${t('docs.signoff_roadmap')}</span>${group('signoff-stage', t('docs.signoff_stage_group'), v.stageOptions, 'data-docs-signoff-stage')}</div>
        <p class="muted small" data-testid="signoff-stage-note">${esc(v.stageNote)}</p>
        <ol class="docs-plan-signoff-rows">${v.rows.map((r, k) => `
          <li class="docs-plan-signoff-row${r.skipped ? ' skipped' : ''}"${r.skipped ? '' : ' data-testid="signoff-issue"'}>
            <span class="mono muted small">${k + 1}</span><span class="docs-plan-signoff-title" data-testid="signoff-issue-title" title="${esc(r.title)}">${esc(r.title)}</span>
            ${r.skipped ? `<span class="muted small">${esc(r.skip)}</span>` : labelsHtml(r.labels)}
          </li>`).join('')}</ol>
      </section>`; // i18n-ignore
  }

  function doneHtml(record) {
    const v = done(record.result);
    const button = (a) => `<button type="button" class="btn sm" data-docs-signoff-action="${a.id}">${esc(a.label)}</button>`; // i18n-ignore
    return `
      <section class="docs-plan-signoff" data-testid="signoff-done" aria-label="${esc(t('docs.signoff_title'))}">
        <div class="docs-plan-signoff-head"><b>${t('docs.signoff_done_title', { count: v.rows.length })}</b></div>
        <ol class="docs-plan-signoff-rows">${v.rows.map((r) => `
          <li class="docs-plan-signoff-row" data-testid="signoff-issue"><span class="docs-plan-signoff-title" title="${esc(r.title)}">${esc(r.title)}</span>
            ${r.url ? `<a class="mono" href="${esc(r.url)}" target="_blank" rel="noreferrer">${esc(r.ref)}</a>` : `<span class="mono">${esc(r.ref)}</span>`}</li>`).join('')}</ol>
        <div class="row docs-plan-signoff-line"><span class="muted small">${t('docs.signoff_epic_issues')}</span>
          <span data-testid="signoff-epic"><a href="${esc(v.epicUrl || '#')}" target="_blank" rel="noreferrer">${esc(v.epicLabel)}</a></span>
          <span class="muted small">· ${esc(v.where || t('docs.signoff_out'))}</span>${button(v.action)}</div>
        ${record.error ? `<p class="small error">${esc(t('docs.signoff_error', { error: record.error }))}</p>` : ''}
      </section>`; // i18n-ignore
  }

  function create(ctx) {
    const { docs } = ctx;
    // the open plan's sign-off: its choices and what it read (epics, roadmap), by item; the record after the accept
    let s = null;
    let timer = null;
    const issuesLanguage = () => {
      const settings = typeof state !== 'undefined' ? state.settings : null; // app.js's
      const lang = g.Language?.issuesLanguage?.(settings || {});
      return lang === 'pt-BR' ? 'pt-BR' : 'en';
    };
    const isPlanGate = (o) => o?.doc === 'plan' && o.gate && !o.gate.edit && !g.DocsPrimary.yesNoGate(o.gate);

    function load(o) {
      s = { item: o.item, runId: null, language: issuesLanguage(), stage: 'new', epic: null, epics: [], roadmap: null, record: null, ready: false };
      const mine = s;
      const it = docs.items.find((i) => i.item === o.item) || { item: o.item };
      Promise.all([api.getBacklog(docs.projectId).catch(() => null), api.getRoadmap(docs.projectId).catch(() => null)]).then(([b, r]) => {
        if (s !== mine) return;
        s.epics = b?.epics || [];
        s.roadmap = r || { state: 'planned', stages: [] };
        s.epic = suggestEpic({ item: it, epics: s.epics });
        s.ready = true;
        ctx.render();
      });
    }

    // the sign-off's state for the open document; null when it has none
    function stateOf(o) {
      if (!o || o.doc !== 'plan') return null;
      if (s?.item !== o.item) {
        if (!isPlanGate(o)) return null;
        load(o);
      }
      return s;
    }

    function current(o) {
      const st = stateOf(o);
      if (!st?.ready || !isPlanGate(o)) return null;
      const it = docs.items.find((i) => i.item === o.item);
      const issues = steps({ source: o.data?.source?.markdown, translation: o.data?.translation?.markdown, title: it?.title || o.item });
      return preview({ issues, language: st.language, epic: st.epic, stage: st.stage, roadmap: st.roadmap });
    }

    function html(o) {
      const st = stateOf(o);
      if (st?.record?.result) return doneHtml(st.record);
      const v = current(o);
      return v ? previewHtml(v, st) : '';
    }

    // the record read again until file_issues filed the issues (or failed placing them)
    function poll() {
      clearTimeout(timer);
      const mine = s;
      if (!mine?.runId || mine.record?.result || mine.record?.error) return;
      timer = setTimeout(async () => {
        if (s !== mine) return;
        try { mine.record = await api.planSignoff(mine.runId); } catch { /* read again */ }
        if (s !== mine) return;
        if (mine.record?.result || mine.record?.error) ctx.render();
        else poll();
      }, POLL_MS);
    }

    // before the accept: the choices kept in the run's folder, the issues' language for the filer
    async function choose(o) {
      const st = stateOf(o);
      if (!st?.ready || !o.runId) return null;
      const epic = st.epic?.isNew === false ? { id: st.epic.id } : { title: st.epic?.title || o.item };
      await api.choosePlanSignoff(o.runId, { epic, stage: st.stage, language: st.language });
      st.runId = o.runId;
      poll();
      return st.language;
    }

    // the accept's feedback to the run: the issues' language chosen at sign-off (write-doc's file_issues reads it)
    const feedback = (o, choice) => (choice === 'accept' && s?.runId && s.runId === o?.runId ? `issues_language: ${s.language}` : ''); // i18n-ignore

    async function act(id) {
      if (id === 'open-roadmap') return ctx.showView('roadmap');
      if (id !== 'put-on-roadmap' || !s?.runId) return undefined;
      try { s.record = await api.placePlanOnRoadmap(docs.projectId, s.runId); } catch (e) { ctx.error(errMsg(e)); }
      return ctx.render();
    }

    // a click of the sign-off; true when it was one
    function click(el) {
      if (!s) return false;
      const lang = el('[data-docs-signoff-lang]');
      const stage = el('[data-docs-signoff-stage]');
      const action = el('[data-docs-signoff-action]');
      if (lang) s.language = lang.dataset.docsSignoffLang;
      else if (stage) s.stage = stage.dataset.docsSignoffStage;
      else if (action) { act(action.dataset.docsSignoffAction); return true; } else return false;
      ctx.render();
      return true;
    }

    return {
      acceptLabel: (o) => current(o)?.acceptLabel || null,
      choose,
      click,
      feedback,
      html,
    };
  }

  g.DocsSignoff = {
    create,
    done,
    preview,
    steps,
    suggestEpic,
  };
})(typeof window !== 'undefined' ? window : globalThis);
