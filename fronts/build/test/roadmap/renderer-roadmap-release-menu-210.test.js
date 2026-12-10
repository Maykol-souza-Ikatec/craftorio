// #210: a release block on the Roadmap (#291) gets a ⋮ menu like a stage's (the shared menu,
// packages/ui-kit/menu.js, #748). A release whose run ended (held, failed) or shipped offers
// "Remove from the roadmap" and "Open run"; a release whose run is in progress (checking, waiting at
// its Ship gate) offers Stop and "Open run", never Remove. Remove asks a confirm naming the release
// ("Remove Release 1.0.0 from the roadmap? Its run stays in the history"), then asks the service to
// drop the release entry (its cut line and its block). #253: a block placed from a release run with no
// entry (failed, held) offers Remove too, removed by its version.
// Acceptance tests written before the code.
//
// Harness: the one of test/renderer-roadmap-stage-menu-748.test.js (backlog-roadmap.js whole in a vm
// sandbox on the mini DOM, menu.js loaded before it, #bl-list's clicks to BacklogRoadmap.onClick).
// Only window.api and confirmDialog are fakes.
//
// Assumed (chosen here):
// - each release block (data-testid="roadmap-release-block") holds a ⋮ button
//   data-testid="roadmap-release-menu" (aria-haspopup="menu"); a click opens one role="menu" element
//   (Menu.menuHtml: entries role="menuitem");
// - its entries carry data-rm-release-action="open" | "remove" | "stop" | "recheck" (analogous to the
//   stage menu's data-rm-* entries); "Remove from the roadmap" is the remove entry's label;
// - Remove, confirmed, calls api.removeRoadmapRelease(projectId, releaseId) (channel
//   roadmap:remove-release), releaseId = the release entry's id; refused confirm: no call.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('vm');
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox.js');
const { createDom, textOf } = require('@craftorio/ui-kit/test/mini-dom');
const H = require('../roadmap-status-helpers');

const view = { showAll: true, since: 'total' };
const tick = () => new Promise((r) => setTimeout(r, 0));
const settle = async (n = 6) => { for (let i = 0; i < n; i++) await tick(); };

function loadPage(data, { confirm = true } = {}) {
  const rl = H.loadRunList({ now: H.NOW });
  const calls = { render: 0, confirm: [], remove: [], removeArgs: [], save: 0, errors: [] };
  const sandbox = {
    console,
    esc: H.esc,
    state: { runs: new Map(), runMeta: new Map() },
    errMsg: (e) => String(e?.message || e),
    simulationMode: () => false,
    confirmDialog: async (...a) => { calls.confirm.push(a.map((x) => String(x ?? '')).join(' ‖ ')); return confirm; },
    keptWorkDialog: async () => null,
    choiceDialog: async () => null,
    fmtDur: (ms) => (ms == null ? 'unknown' : `${Math.round(ms / 1000)}s`),
    robotAvatar: (...a) => rl.robotAvatar(...a),
    displayName: H.displayName,
    agentLabel: H.agentLabel,
    PERSON_SVG: rl.PERSON,
    ENGINE_SVG: rl.ENGINE,
    progressChip: (...a) => rl.progressChip(...a),
    ChainModel: { chainBadgesHtml: () => '' },
    scheduleRender: () => {},
    markdownHtml: (s) => H.esc(s),
    uiLocale: () => 'en-US', // app.js's (#387: the roadmap's dates follow the interface language)
    placePopover: () => {},
    requestAnimationFrame: (f) => setTimeout(f, 0),
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    api: {
      listWorkflows: async () => [],
      saveRoadmap: async (projectId, stages) => { calls.save += 1; return { roadmap: { state: 'planned', stages }, issues: [] }; },
      removeRoadmapRelease: async (projectId, releaseId, ...rest) => {
        calls.remove.push(`${String(projectId)}:${String(releaseId)}`);
        // #253: every argument as a primitive (a release without an entry is removed by its version)
        calls.removeArgs.push([projectId, releaseId, ...rest].map((a) => (a && typeof a === 'object' ? JSON.stringify(a) : a == null ? '' : String(a))));
        return { roadmap: { state: 'paused', stages: [] }, issues: [], edit: { id: 'e1', label: 'Removed Release 1.0.0 from the roadmap' } };
      },
      startRoadmap: async () => ({ roadmap: { state: 'running', stages: [] } }),
      roadmapItem: async () => ({ roadmap: { state: 'planned', stages: [] } }),
      pauseRoadmap: async () => ({ roadmap: { state: 'paused', stages: [] }, issues: [] }),
    },
  };
  sandbox.setTimeout = setTimeout;
  sandbox.clearTimeout = clearTimeout;
  sandbox.setInterval = () => 0;
  sandbox.clearInterval = () => {};
  const dom = createDom({ window: sandbox });
  Object.assign(sandbox, { window: sandbox, document: dom.document }, dom.classes);
  sandbox.showRun = () => {};
  vm.createContext(withI18n(sandbox));
  H.installClock(sandbox, H.NOW);
  H.evalStatusPill(sandbox);
  vm.runInContext(H.read('..', '..', '..', 'packages', 'shared', 'run-progress-model.js'), sandbox);
  vm.runInContext(H.read('..', '..', '..', 'packages', 'shared', 'default-workflow.js'), sandbox);
  vm.runInContext(H.read('..', '..', '..', 'packages', 'shared', 'roadmap-model.js'), sandbox);
  vm.runInContext(H.read('..', '..', '..', 'packages', 'shared', 'run-inputs.js'), sandbox);
  vm.runInContext(H.read('workflow-inputs.js'), sandbox);
  if (H.exists('estimates.js')) vm.runInContext(H.read('estimates.js'), sandbox);
  if (H.exists('menu.js')) vm.runInContext(H.read('menu.js'), sandbox, { filename: 'menu.js' });
  vm.runInContext(H.read('views', 'backlog', 'backlog-roadmap-meters.js'), sandbox);
  vm.runInContext(H.read('views', 'backlog', 'backlog-roadmap.js'), sandbox);
  const R = sandbox.BacklogRoadmap;
  const doc = dom.document;
  const ctx = {
    projectId: 'p1',
    setData: (d) => { if (d?.roadmap) data.roadmap = d.roadmap; },
    setError: (e) => calls.errors.push(String(e)),
    setShowAll() {},
    setSince() {},
    render: () => { calls.render += 1; doc.querySelector('#bl-list').innerHTML = R.html(data, () => {}, view); },
  };
  doc.body.innerHTML = `<div id="elsewhere-box"><button type="button" id="elsewhere">elsewhere</button></div><div id="bl-list">${R.html(data, () => {}, view)}</div>`;
  let pending = Promise.resolve();
  doc.querySelector('#bl-list').addEventListener('click', (e) => { pending = R.onClick(e, ctx, data); });
  doc.addEventListener('keydown', (e) => R.onKeyDown(e, ctx));
  doc.addEventListener('click', (e) => { if (e.target.isConnected && !e.target.closest('#bl-list') && R.closeMenu()) ctx.render(); });
  const done = async () => { await pending; await settle(); };
  return { doc, calls, done };
}

const done = (id, n) => H.item(id, 'done', n, `Issue ${n}`, { runId: `run-${id}`, runs: [`run-${id}`] });
const rel = (id, name, over = {}) => ({ kind: 'release', id, name, ...over });

// Five releases, each a release entry after its stage (#555): 1.0.0 shipped, 1.1.0 on hold, 1.2.0
// failed, 1.3.0 in progress (`runStatus`: checking or waiting at Ship), 1.4.0 planned.
function fixture(runStatus = 'checking') {
  return {
    roadmap: {
      state: 'paused',
      updatedAt: null,
      stages: [
        // an open item in stage 1 keeps the view on the first page (#268 draws earlier pages folded)
        { id: 'st1', name: 'Login', note: '', items: [done('i1', 1), H.item('i6', 'planned', 6, 'Issue 6')] },
        rel('rel-e-100', '1.0.0', { status: 'shipped', runId: 'rel-100' }),
        { id: 'st2', name: 'Profile', note: '', items: [done('i2', 2)] },
        rel('rel-e-110', '1.1.0', { status: 'held', runId: 'rel-110' }),
        { id: 'st3', name: 'Payments', note: '', items: [done('i3', 3)] },
        rel('rel-e-120', '1.2.0', { status: 'failed', runId: 'rel-120' }),
        { id: 'st4', name: 'Reports', note: '', items: [done('i4', 4)] },
        rel('rel-e-130', '1.3.0', { status: 'running', runId: 'rel-130' }),
        { id: 'st5', name: 'Alerts', note: '', items: [H.item('i5', 'planned', 5, 'Issue 5')] },
        rel('rel-e-140', '1.4.0'),
      ],
    },
    issues: [1, 2, 3, 4, 5, 6].map((n) => ({ number: n, title: `Issue ${n}`, labels: [] })),
    releases: {
      releases: [
        { version: '1.0.0', status: 'shipped', runId: 'rel-100', tag: 'v1.0.0', date: '2026-10-05T12:00:00Z', runs: ['run-i1'], issues: [{ number: 1 }], cost: 1 },
        { version: '1.1.0', status: 'held', runId: 'rel-110', runs: ['run-i2'] },
        { version: '1.2.0', status: 'failed', runId: 'rel-120', runs: ['run-i3'] },
        { version: '1.3.0', status: runStatus, runId: 'rel-130', runs: ['run-i4'] },
        { version: '1.4.0', status: 'planned', runs: [], estimate: { usd: 2, minutes: 30 } },
      ],
    },
  };
}

const hiddenEl = (el) => { for (let e = el; e && e.getAttribute; e = e.parentNode) if (e.hidden || e.hasAttribute('hidden') || e.classList.contains('hidden') || e.style?.display === 'none') return true; return false; };
const openMenus = (doc) => [...doc.querySelectorAll('[role="menu"]')].filter((m) => m.isConnected && !hiddenEl(m));
const blockOf = (doc, version) => doc.querySelector(`#bl-list [data-testid="roadmap-release-block"][data-release="${version}"]`);
const menuButton = (doc, version) => blockOf(doc, version)?.querySelector('[data-testid="roadmap-release-menu"]') || null;
const labelOf = (el) => textOf(el.querySelector('.ui-menu-label') || el).replace(/^[^\p{L}]+/u, '').trim();
const actions = (menu) => [...menu.querySelectorAll('[role="menuitem"]')].map((el) => String(el.getAttribute('data-rm-release-action') || '')).filter(Boolean).sort();
const entry = (menu, action) => menu.querySelector(`[role="menuitem"][data-rm-release-action="${action}"]`);

async function openReleaseMenu(page, version) {
  const button = menuButton(page.doc, version);
  assert.ok(button, `Release ${version}'s block has a ⋮ button (data-testid="roadmap-release-menu")`);
  button.click();
  await page.done();
  const menus = openMenus(page.doc);
  assert.equal(menus.length, 1, `one menu open for Release ${version}`);
  return menus[0];
}

test('#210 every release block (shipped, held, failed, in progress, planned) has a ⋮ menu button', () => {
  const page = loadPage(fixture());
  const versions = ['1.0.0', '1.1.0', '1.2.0', '1.3.0', '1.4.0'];
  assert.deepEqual(versions.map((v) => !!blockOf(page.doc, v)), versions.map(() => true), 'the five blocks are drawn');
  assert.deepEqual(versions.map((v) => !!menuButton(page.doc, v)), versions.map(() => true));
  assert.deepEqual(versions.map((v) => String(menuButton(page.doc, v).getAttribute('aria-haspopup'))), versions.map(() => 'menu'));
});

test('#210 a shipped, held or failed release\'s menu offers Remove from the roadmap and Open run, no Stop', async () => {
  for (const version of ['1.0.0', '1.1.0', '1.2.0']) {
    const page = loadPage(fixture());
    const menu = await openReleaseMenu(page, version);
    const got = actions(menu);
    assert.deepEqual([got.includes('remove'), got.includes('open'), got.includes('stop')], [true, true, false], `Release ${version}: ${got.join(', ')}`);
    assert.match(labelOf(entry(menu, 'remove')), /^Remove from (the )?roadmap$/, `Release ${version}'s remove label`);
  }
});

test('#210 a release whose run is in progress (checking, waiting at Ship) offers Stop and Open run, never Remove', async () => {
  for (const runStatus of ['checking', 'waiting']) {
    const page = loadPage(fixture(runStatus));
    const menu = await openReleaseMenu(page, '1.3.0');
    const got = actions(menu);
    assert.deepEqual([got.includes('stop'), got.includes('open'), got.includes('remove')], [true, true, false], `${runStatus}: ${got.join(', ')}`);
  }
});

test('#210 Remove asks a confirm naming the release and saying its run stays in the history, then removes the release entry', async () => {
  const page = loadPage(fixture());
  const menu = await openReleaseMenu(page, '1.0.0');
  entry(menu, 'remove').click();
  await page.done();
  assert.equal(page.calls.confirm.length, 1, 'one confirm asked');
  assert.match(page.calls.confirm[0], /Release 1\.0\.0/);
  assert.match(page.calls.confirm[0], /history/i);
  assert.deepEqual([...page.calls.remove], ['p1:rel-e-100']);
  assert.deepEqual(page.calls.errors, []);
});

test('#210 Remove refused at the confirm leaves the release where it is (no call)', async () => {
  const page = loadPage(fixture(), { confirm: false });
  const menu = await openReleaseMenu(page, '1.2.0');
  entry(menu, 'remove').click();
  await page.done();
  assert.equal(page.calls.confirm.length, 1, 'one confirm asked');
  assert.deepEqual([page.calls.remove.length, page.calls.save], [0, 0]);
});

// #253 (replaces #210's "a release placed by its runs offers Open run but never Remove"): a block placed
// from a release run that did not ship (no release entry, no cut line) can leave the roadmap too, by its
// version. Assumed: api.removeRoadmapRelease(projectId, releaseId, version) with no entry id (empty,
// null or undefined) and the version, or the version in an object argument ({ version }).
const withoutEntry = (id) => { const data = fixture(); data.roadmap.stages = data.roadmap.stages.filter((s) => s.id !== id); return data; };
const ENTRY_IDS = ['rel-e-100', 'rel-e-110', 'rel-e-120', 'rel-e-130', 'rel-e-140'];

test('#253 a failed or held release placed by its run, with no release entry, offers Remove from the roadmap and Open run', async () => {
  for (const [id, version] of [['rel-e-120', '1.2.0'], ['rel-e-110', '1.1.0']]) {
    // the version has no entry any more: the Roadmap places it after its stage by its run (#291), `cut` false
    const page = loadPage(withoutEntry(id));
    const menu = await openReleaseMenu(page, version);
    const got = actions(menu);
    assert.deepEqual([got.includes('remove'), got.includes('open')], [true, true], `Release ${version}: ${got.join(', ')}`);
    assert.match(labelOf(entry(menu, 'remove')), /^Remove from (the )?roadmap$/, `Release ${version}'s remove label`);
  }
});

test('#253 Remove on a release with no entry asks the same confirm, then removes it by its version (no entry id)', async () => {
  const page = loadPage(withoutEntry('rel-e-120'));
  const menu = await openReleaseMenu(page, '1.2.0');
  assert.equal(!!entry(menu, 'remove'), true, 'the menu has a remove entry');
  entry(menu, 'remove').click();
  await page.done();
  assert.equal(page.calls.confirm.length, 1, 'one confirm asked');
  assert.match(page.calls.confirm[0], /Release 1\.2\.0/);
  assert.match(page.calls.confirm[0], /history/i);
  assert.equal(page.calls.removeArgs.length, 1, 'one removeRoadmapRelease call');
  const [projectId, ...rest] = page.calls.removeArgs[0];
  assert.equal(projectId, 'p1');
  assert.equal(rest.some((a) => a === '1.2.0' || /"version":"1\.2\.0"/.test(a)), true, `the version is passed: ${rest.join(' | ')}`);
  assert.equal(rest.some((a) => ENTRY_IDS.some((e) => a.includes(e))), false, `no release entry id is passed: ${rest.join(' | ')}`);
  assert.deepEqual(page.calls.errors, []);
});

test('#253 Remove on a release with no entry refused at the confirm makes no call', async () => {
  const page = loadPage(withoutEntry('rel-e-120'), { confirm: false });
  const menu = await openReleaseMenu(page, '1.2.0');
  assert.equal(!!entry(menu, 'remove'), true, 'the menu has a remove entry');
  entry(menu, 'remove').click();
  await page.done();
  assert.equal(page.calls.confirm.length, 1, 'one confirm asked');
  assert.deepEqual([page.calls.removeArgs.length, page.calls.save], [0, 0]);
});

test('#210 the confirm text exists in en.json and pt-BR.json with the release name as a placeholder', () => {
  const en = require('@craftorio/shared/i18n/en.json');
  const pt = require('@craftorio/shared/i18n/pt-BR.json');
  const keys = Object.keys(en).filter((k) => k.startsWith('backlog_roadmap.') && /\{\w+\}/.test(en[k]) && /history/i.test(en[k]) && /^Remove\b/.test(en[k]) && /roadmap/i.test(en[k]));
  assert.ok(keys.length >= 1, 'an en.json backlog_roadmap text "Remove {name} from the roadmap? Its run stays in the history"');
  for (const k of keys) {
    assert.equal(typeof pt[k], 'string', `pt-BR.json has ${k}`);
    const vars = (s) => (s.match(/\{\w+\}/g) || []).sort().join(',');
    assert.equal(vars(pt[k]), vars(en[k]), `${k}: same placeholders`);
  }
});
