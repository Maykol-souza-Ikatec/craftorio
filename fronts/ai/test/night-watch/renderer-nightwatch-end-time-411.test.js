// #411 (acceptance tests, written before the code): the Night watch screen
// (fronts/ai/views/nightwatch/nightwatch.js) shows its end time before the watch is turned on, and the
// permission texts in full. The view is loaded whole into a vm sandbox with app.js's globals stubbed
// and a tiny fake DOM (as test/renderer-nightwatch-limits-337.test.js does): #nw-body keeps the HTML
// it is given and turns every element with an id or a data-testid into an object that holds the
// handlers the view wires.
// What these tests pin down (data-testids shared with the E2E scenarios, kept exactly):
//   nw-status (the status block, shown with the watch off, nothing ticked), nw-until (its "On until"
//   datetime-local field, prefilled with the default end), nw-until-preset (the "In 8 h" shortcut),
//   nw-turn-on (the primary action "Turn the night watch on"), nw-until-error (the error under the
//   field), nw-perm-help / nw-perm-undo (a permission's "what it does" and "Undo" lines, in full).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pageFileOf = (rel) => require('../../../../scripts/source-tree').pageFile(path.join(__dirname, '..', '..', '..', '..'), rel);
const vm = require('vm');
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox.js');
const night = require('@craftorio/engine/domains/night/night-watch');

const src = fs.readFileSync(pageFileOf('views/nightwatch/nightwatch.js'), 'utf8');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const decode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
const HOUR = 3600e3;

function element(extra = {}) {
  const listeners = {};
  return {
    onclick: null, onchange: null, onsubmit: null, oninput: null, onkeydown: null, checked: false, disabled: false, dataset: {}, textContent: '', title: '', value: '',
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
    insertAdjacentHTML() {},
    addEventListener(type, fn) { (listeners[type] ??= []).push(fn); },
    focus() {},
    listeners,
    ...extra,
  };
}

function body() {
  const b = { html: '', ids: {}, testids: {} };
  Object.defineProperty(b, 'innerHTML', {
    get: () => b.html,
    set: (html) => {
      b.html = String(html);
      b.ids = {};
      b.testids = {};
      for (const m of b.html.matchAll(/<(\w+)\b([^>]*)>/g)) {
        const attrs = m[2];
        const id = /\sid="([^"]+)"/.exec(attrs)?.[1];
        const testid = /\sdata-testid="([^"]+)"/.exec(attrs)?.[1];
        if (!id && !testid) continue;
        const value = decode(/\svalue="([^"]*)"/.exec(attrs)?.[1] ?? '');
        const el = element({ id, value, checked: /\schecked\b/.test(attrs), dataset: { testid } });
        if (id) b.ids[id] = el;
        if (testid) b.testids[testid] = el;
      }
    },
  });
  return b;
}

function outerHtml(html, at) {
  const name = /^<(\w+)/.exec(html.slice(at))[1];
  if (/^(input|img|br|hr|meta|link)$/i.test(name)) return html.slice(at, html.indexOf('>', at) + 1);
  const re = new RegExp(`<(/?)${name}\\b[^>]*>`, 'gi');
  re.lastIndex = at;
  let depth = 0;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    depth += m[1] ? -1 : 1;
    if (depth === 0) return html.slice(at, m.index + m[0].length);
  }
  return html.slice(at);
}
// every element carrying data-testid="<testid>", as HTML strings
function allOuter(html, testid) {
  const re = new RegExp(`<\\w+\\b[^>]*\\sdata-testid="${testid}"[^>]*>`, 'g');
  return [...html.matchAll(re)].map((m) => outerHtml(html, m.index));
}
const outerOf = (html, testid) => allOuter(html, testid)[0] ?? null;
const textOfHtml = (o) => decode(o.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const textOf = (html, testid) => { const o = outerOf(html, testid); return o == null ? null : textOfHtml(o); };
const startTag = (o) => o.slice(0, o.indexOf('>') + 1);

function stateWith({ watch = { on: false, active: false }, catalog = night.PERMISSIONS } = {}) {
  return {
    oracle: true,
    watch,
    permissions: { catalog, never: night.NEVER_ALLOWED, allowed: ['retry'], updatedAt: null, defaults: true },
    runs: { active: 0, waiting: 0 },
    loopCap: night.LOOP_CAP,
    simulation: false,
    limits: { day: { context: 40000000, cost: 120, duration: 28800000, budget: 75 }, tonight: null },
  };
}

function loadView(state, apiOverrides = {}) {
  const box = body();
  const replay = element();
  let view = null;
  const calls = { watch: [], limits: [] };
  const lookup = (sel) => {
    if (sel === '#nw-body') return box;
    if (sel === '#btn-nw-replay') return replay;
    if (sel.startsWith('#')) return box.ids[sel.slice(1)] || null;
    const t = /^\[data-testid="([^"]+)"\]$/.exec(sel);
    return t ? box.testids[t[1]] || null : null;
  };
  const sandbox = {
    esc,
    errMsg: (e) => String(e?.message || e),
    fmtDur: (ms) => `${ms} ms`,
    dateOf: (iso) => String(iso),
    confirmDialog: async () => true,
    showView: () => {},
    state: { view: 'nightwatch' },
    registerView: (v) => { view = v; },
    setInterval: () => 0,
    console,
    TimeZone: {
      current: () => 'UTC',
      inputValue: (d) => new Date(d).toISOString().slice(0, 16),
      nextAt: () => new Date(Date.now() + 8 * HOUR),
      parseInput: (v) => Date.parse(`${v}:00.000Z`),
    },
    $: lookup,
    document: { querySelectorAll: (sel) => { const e = lookup(sel); return e ? [e] : []; }, querySelector: lookup },
    api: {
      nightWatchState: async () => state.current,
      nightWatchReport: async () => ({ nights: [], baseline: night.BASELINE }),
      setOracleNightWatch: async (...args) => { calls.watch.push(args); return {}; },
      setNightWatchLimits: async (...args) => { calls.limits.push(args); return state.current; },
      ...apiOverrides,
    },
  };
  sandbox.window = sandbox;
  vm.createContext(withI18n(sandbox));
  vm.runInContext(src, sandbox);
  assert.ok(view, 'nightwatch.js did not call registerView');
  return { view, box, calls };
}

// the screen as it opens: the watch off, nothing ticked or clicked
async function openScreen(state = { current: stateWith() }) {
  const loaded = loadView(state);
  loaded.view.mount();
  await loaded.view.show();
  return loaded;
}

async function click(el) {
  assert.ok(el, 'no such control');
  const ev = { target: el, preventDefault() {}, stopPropagation() {} };
  if (el.onclick) await el.onclick(ev);
  for (const fn of el.listeners.click || []) await fn(ev);
}
async function change(el, value) {
  assert.ok(el, 'no such control');
  el.value = value;
  const ev = { target: el, preventDefault() {}, stopPropagation() {} };
  for (const h of [el.oninput, el.onchange]) if (h) await h(ev);
  for (const fn of [...(el.listeners.input || []), ...(el.listeners.change || [])]) await fn(ev);
}
const inputValue = (d) => new Date(d).toISOString().slice(0, 16);

test('#411 with the watch off and nothing ticked, the status block shows an "On until" field prefilled with the default end', async () => {
  const before = Date.now();
  const { box } = await openScreen();
  assert.ok(outerOf(box.html, 'nw-status'), 'no nw-status block with the watch off');
  const field = outerOf(box.html, 'nw-until');
  assert.ok(field, 'no nw-until field before the switch is turned on');
  assert.match(startTag(field), /^<input\b[^>]*\stype="datetime-local"/);
  assert.match(textOf(box.html, 'nw-status'), /On until/);
  const value = box.testids['nw-until'].value;
  assert.match(value, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, `the field is prefilled (got "${value}")`);
  // the default end: 8 hours from now in this sandbox (TimeZone.nextAt)
  const at = Date.parse(`${value}:00.000Z`);
  assert.ok(at > before + 7 * HOUR && at <= Date.now() + 8 * HOUR + 60e3, `the default end is about 8 h from now (got ${value})`);
});

test('#411 the status block offers the "In 8 h" shortcut and "Turn the night watch on" as its primary action', async () => {
  const { box } = await openScreen();
  const preset = outerOf(box.html, 'nw-until-preset');
  assert.ok(preset, 'no nw-until-preset shortcut');
  assert.equal(textOfHtml(preset), 'In 8 h');
  const on = outerOf(box.html, 'nw-turn-on');
  assert.ok(on, 'no nw-turn-on action');
  assert.match(startTag(on), /^<button\b/);
  assert.match(startTag(on), /\bclass="[^"]*\bprimary\b/);
  assert.equal(textOfHtml(on), 'Turn the night watch on');
});

test('#411 "In 8 h" sets the end time to 8 hours from now', async () => {
  const { box } = await openScreen();
  await change(box.testids['nw-until'], inputValue(Date.now() + HOUR));
  await click(box.testids['nw-until-preset']);
  const at = Date.parse(`${box.testids['nw-until'].value}:00.000Z`);
  assert.ok(Math.abs(at - (Date.now() + 8 * HOUR)) < 2 * 60e3, `the end is 8 h from now (got ${box.testids['nw-until'].value})`);
});

test('#411 turning it on with an end time in the past shows the error and does not turn the watch on', async () => {
  const { box, calls } = await openScreen();
  await change(box.testids['nw-until'], inputValue(Date.now() - 2 * HOUR));
  await click(box.testids['nw-turn-on']);
  assert.equal(calls.watch.length, 0, 'the watch was turned on with a past end time');
  assert.match(textOf(box.html, 'nw-until-error') || '', /Pick an end time in the future/);
  assert.ok(outerOf(box.html, 'nw-until'), 'the field stays shown with the error');
});

test('#411 turning it on with the prefilled end turns the watch on until that time', async () => {
  const { box, calls } = await openScreen();
  const value = box.testids['nw-until'].value;
  await click(box.testids['nw-turn-on']);
  assert.equal(calls.watch.length, 1, 'the watch was not turned on');
  const arg = calls.watch[0][0];
  assert.equal(arg.on, true);
  assert.equal(arg.until, new Date(`${value}:00.000Z`).toISOString());
  assert.equal(calls.limits.length, 0, 'no limits sent when they are not expanded');
});

test('#411 ticking the switch with the watch off keeps it ticked and keeps the end time typed; unticking puts the default end back', async () => {
  const { box, calls } = await openScreen();
  const typed = inputValue(Date.now() + 3 * HOUR);
  await change(box.testids['nw-until'], typed);
  const sw = box.ids['nw-switch'];
  sw.checked = true;
  await sw.onchange({ target: sw });
  assert.equal(box.ids['nw-switch'].checked, true, 'the switch shows ticked');
  assert.equal(box.testids['nw-until'].value, typed, 'the typed end time is kept');
  assert.equal(calls.watch.length, 0, 'ticking the switch alone does not turn the watch on');
  const again = box.ids['nw-switch'];
  again.checked = false;
  await again.onchange({ target: again });
  assert.equal(box.ids['nw-switch'].checked, false, 'the switch shows unticked');
  assert.notEqual(box.testids['nw-until'].value, typed, 'unticking discards the typed end time');
  const at = Date.parse(`${box.testids['nw-until'].value}:00.000Z`);
  assert.ok(Math.abs(at - (Date.now() + 8 * HOUR)) < 2 * 60e3, `back to the default end (got ${box.testids['nw-until'].value})`);
});

test('#411 pressing Enter in the status block (submitting it) checks the end time like the button', async () => {
  const { box, calls } = await openScreen();
  await change(box.testids['nw-until'], inputValue(Date.now() - HOUR));
  await box.ids['nw-form'].onsubmit({ preventDefault() {} });
  assert.equal(calls.watch.length, 0, 'a past end time does not turn the watch on');
  assert.match(textOf(box.html, 'nw-until-error') || '', /Pick an end time in the future/);
  const future = inputValue(Date.now() + 2 * HOUR);
  await change(box.testids['nw-until'], future);
  await box.ids['nw-form'].onsubmit({ preventDefault() {} });
  assert.equal(calls.watch.length, 1);
  assert.equal(calls.watch[0][0].until, new Date(`${future}:00.000Z`).toISOString());
});

test('#411 a refusal to turn the watch on shows its reason under the end time and lets the person try again', async () => {
  // the api is the system boundary: it refuses
  const { view, box } = loadView({ current: stateWith() }, { setOracleNightWatch: async () => { throw new Error('The Oracle is not running'); } });
  view.mount();
  await view.show();
  await click(box.testids['nw-turn-on']);
  assert.match(textOf(box.html, 'nw-until-error') || '', /The Oracle is not running/);
  assert.doesNotMatch(startTag(outerOf(box.html, 'nw-turn-on')), /\sdisabled\b/, 'the button can be used again');
  assert.doesNotMatch(startTag(outerOf(box.html, 'nw-until')), /\sdisabled\b/, 'the field can be edited again');
});

test('#411 with the watch on (or under Self-healing) there is no status block to turn it on', async () => {
  const until = new Date(Date.now() + 6 * HOUR).toISOString();
  const on = { on: true, active: true, until, startedAt: new Date().toISOString(), by: 'the owner', selfHealing: false };
  for (const watch of [on, { ...on, until: null, selfHealing: true }]) {
    const { box } = await openScreen({ current: stateWith({ watch }) });
    assert.equal(outerOf(box.html, 'nw-status'), null, `a status block with the watch on (selfHealing: ${watch.selfHealing})`);
    assert.equal(outerOf(box.html, 'nw-turn-on'), null);
  }
});

test('#411 every permission shows its description and its Undo in full, not cut', async () => {
  const long = 'Moves the item to the end of the queue and keeps every note the agents wrote about it, so the morning can pick it up again without losing what the night already learned about the failure';
  const undo = 'Put the item back where it was in the queue, with the same position and the same notes as before the night moved it';
  // an id with no translation: the view shows the catalog's own texts
  const catalog = [{ ...night.PERMISSIONS[0], id: 'long-texts-411', label: 'A permission with long texts', does: long, undo }];
  const { box } = await openScreen({ current: stateWith({ catalog }) });
  const help = outerOf(box.html, 'nw-perm-help');
  const undoLine = outerOf(box.html, 'nw-perm-undo');
  assert.ok(help, 'no nw-perm-help line');
  assert.ok(undoLine, 'no nw-perm-undo line');
  // nw-cut is the class that cuts a line with "…" (one line, ellipsis)
  assert.doesNotMatch(startTag(help), /\bnw-cut\b/, 'the description is still cut with "…"');
  assert.doesNotMatch(startTag(undoLine), /\bnw-cut\b/, 'the Undo is still cut with "…"');
  assert.match(textOfHtml(help), /what the night already learned about the failure$/);
  assert.match(textOfHtml(undoLine), /same notes as before the night moved it$/);
});
