// @ts-check
// Run screen's Events tab (#407): a table of the run's events: time, the type (its family translated, its
// code in mono), the step and a one-line summary, the JSON only when its row's "View JSON" is clicked; chips
// by family, a search and "showing N of M". The filter lives here (runEv), so it survives the screen's
// redraws; the toolbar is drawn once, so the search box keeps its focus while the rows are redrawn.
// renderEvents() is called by run.js (renderRunScreen) while the Events tab shows; loaded before run.js;
// uses app.js globals ($, esc, state, t, timeOf).

const EVENTS_SHOWN = 400;
const EVENT_FAMILIES = ['all', 'step', 'session', 'log', 'other'];
const runEv = { family: 'all', q: '', open: new Set() };
const eventFamily = (type) => {
  const s = String(type || '');
  if (s.startsWith('step.')) return 'step';
  if (s.startsWith('session.')) return 'session';
  if (s === 'log' || s.startsWith('log.')) return 'log';
  return 'other';
};
const EVENT_SUMMARY_KEYS = ['message', 'text', 'reason', 'summary', 'error', 'status', 'to', 'choice'];
function eventSummary(rest) {
  for (const k of EVENT_SUMMARY_KEYS) if (typeof rest[k] === 'string' && rest[k].trim()) return rest[k].trim().replace(/\s+/g, ' ');
  return JSON.stringify(rest).slice(0, 300);
}
// What a row shows, also what the search reads: the step and the summary come from the event without
// seq, ts and run_id (searching a run's id must not match every row).
function eventView(ev) {
  const { seq, ts, type, run_id, ...rest } = ev;
  return { seq, ts, type, rest, step: String(rest.step_id || rest.step || ''), summary: eventSummary(rest) };
}
function eventRows(list) {
  return list.map(({ seq, ts, type, rest, step, summary }) => {
    const fam = eventFamily(type);
    const open = runEv.open.has(seq);
    return `<tr class="ev" data-testid="run-event" data-family="${fam}">
        <td class="ev-time mono muted">${esc(timeOf(ts))}</td>
        <td class="ev-type"><span>${t(`run.event_family_${fam}`)}</span> <code class="mono muted">${esc(type)}</code></td>
        <td class="ev-step mono small">${esc(step)}</td>
        <td class="ev-summary"><span class="text-cut" title="${esc(summary)}">${esc(summary)}</span></td>
        <td class="ev-act"><button type="button" class="link-btn" data-ev-json="${esc(seq)}" aria-expanded="${open}" data-testid="run-event-json">${t(open ? 'run.events_hide_json' : 'run.events_view_json')}</button></td>
      </tr>${open ? `<tr class="ev-json"><td colspan="5"><pre>${esc(JSON.stringify(rest, null, 1))}</pre></td></tr>` : ''}`;
  }).join('');
}
function eventsToolbar(box) {
  box.innerHTML = `<div class="ev-toolbar">
      <div class="ev-chips" role="group" aria-label="${t('run.events_filter')}">${EVENT_FAMILIES.map((f) => `<button type="button" class="chip" data-ev-family="${f}" data-testid="run-events-chip-${f}" aria-pressed="false">${t(`run.event_chip_${f}`)} <b></b></button>`).join('')}</div>
      <input type="search" class="ev-search" data-testid="run-events-search" value="${esc(runEv.q)}" placeholder="${t('run.events_search')}" aria-label="${t('run.events_search')}" spellcheck="false" />
      <span class="small muted ev-count" data-testid="run-events-count" aria-live="polite"></span>
    </div>
    <table class="ev-table"><thead><tr><th>${t('run.events_col_time')}</th><th>${t('run.events_col_type')}</th><th>${t('run.events_col_step')}</th><th>${t('run.events_col_summary')}</th><th></th></tr></thead><tbody class="ev-rows"></tbody></table>`;
  box.querySelector('.ev-search').oninput = (e) => { runEv.q = e.target.value.trim().toLowerCase(); renderEvents(); };
  box.onclick = (e) => {
    const chip = e.target.closest('[data-ev-family]');
    if (chip) { runEv.family = chip.dataset.evFamily; renderEvents(); return; }
    const json = e.target.closest('[data-ev-json]');
    if (!json) return;
    const seq = Number(json.dataset.evJson);
    runEv.open.has(seq) ? runEv.open.delete(seq) : runEv.open.add(seq);
    renderEvents();
  };
}
function renderEvents() {
  const box = $('#tab-events');
  if (!box.querySelector('.ev-rows')) eventsToolbar(box);
  if (runEv.runId !== state.runId) { runEv.runId = state.runId; runEv.open.clear(); }
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  const all = state.events || [];
  const counts = { all: all.length, step: 0, session: 0, log: 0, other: 0 };
  for (const ev of all) counts[eventFamily(ev.type)]++;
  const matches = (v) => (runEv.family === 'all' || eventFamily(v.type) === runEv.family)
    && (!runEv.q || `${v.type} ${v.step} ${v.summary}`.toLowerCase().includes(runEv.q));
  const list = all.map(eventView).filter(matches).slice(-EVENTS_SHOWN);
  box.querySelectorAll('[data-ev-family]').forEach((c) => {
    const on = c.dataset.evFamily === runEv.family;
    c.classList.toggle('active', on);
    c.setAttribute('aria-pressed', String(on));
    c.querySelector('b').textContent = String(counts[c.dataset.evFamily]);
  });
  box.querySelector('.ev-count').textContent = t('run.events_showing', { shown: list.length, total: all.length });
  box.querySelector('.ev-rows').innerHTML = list.length ? eventRows(list) : `<tr><td colspan="5" class="muted small">${t(all.length ? 'run.events_none_match' : 'run.events_none')}</td></tr>`;
  if (atBottom) box.scrollTop = box.scrollHeight;
}
