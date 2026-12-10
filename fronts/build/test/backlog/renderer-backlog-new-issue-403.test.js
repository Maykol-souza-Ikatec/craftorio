// #403 acceptance, written before the code: the Backlog's "New issue" is the screen's primary action and opens a
// drawer of its own (fronts/build/views/backlog/backlog-new-issue.js, listed in apps/desktop/renderer/index.html),
// not the Start workflow drawer: role="dialog", headed "New issue", naming the project and the backlog kind
// ("in demo-app · local backlog"), a labelled "What needs to be done?" textarea, the type as radios (Feature / Fix /
// Other, backlog-issue-type.js), a "Breaks compatibility" checkbox, the workflow in a collapsed "How the issue is
// created" section with "Use another workflow", one primary "Create issue", a secondary "Create and write another"
// and Cancel. Create starts the same run as before (newIssue(): the issue workflow, issue.yaml, for the project,
// with git_platform for a project with a repository, the request, issue_type and breaking) through the Start drawer's
// public API (packages/ui-kit/start-drawer.js openDrawer / startRun, unchanged), so api.startRun receives it.
// Through the whole page (agent-chat-page-harness: index.html's scripts in a vm over mini-dom), workflows/issue.yaml's
// real inputs. The new module is loaded by each test's page. Strings, counts and booleans only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const { loadPage, settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');
const { textOf } = require('@craftorio/ui-kit/test/mini-dom');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const plain = (v) => JSON.parse(JSON.stringify(v));
const issueYaml = yaml.load(fs.readFileSync(path.join(ROOT, 'workflows', 'issue.yaml'), 'utf8'));
const ISSUE_WORKFLOW = { file: 'issue.yaml', name: issueYaml.metadata.name, description: issueYaml.metadata.description, category: issueYaml.metadata.category, inputs: issueYaml.inputs };
const LOCAL_PROJECT = { id: 'p1', name: 'demo-app', folder: 'C:/ws/projects/demo-app', exists: true, repo: null };
const GITHUB_PROJECT = { id: 'p1', name: 'demo-app', folder: 'C:/ws/projects/demo-app', exists: true, repo: 'https://github.com/o/demo-app' };
const issue = { number: 1, title: 'Show the totals', state: 'open', labels: [], assignees: [], body: '', tasks: { done: 0, total: 0 }, updatedAt: '2026-11-20T10:00:00Z' };
const LOCAL_BACKLOG = { projectId: 'p1', issues: [issue] };
const GITHUB_BACKLOG = { projectId: 'p1', platform: 'github', repo: GITHUB_PROJECT.repo, syncedAt: '2026-11-23T10:00:00Z', issues: [{ ...issue, url: `${GITHUB_PROJECT.repo}/issues/1` }] };
const TASK = 'The totals row hides the last column on a small window';

// The Backlog of `project`, the Start drawer's openDrawer / startRun wrapped (recorded, then the real ones run).
// `workflows`: what api.listWorkflows lists; `started`: what api.startRun answers (a function: called, its promise awaited).
async function backlog({ project = LOCAL_PROJECT, data = LOCAL_BACKLOG, lang = 'en', workflows = [ISSUE_WORKFLOW], started = { runId: 'r-403' } } = {}) {
  const page = await loadPage({
    api: {
      listProjects: async () => [plain(project)],
      listPipelines: async () => [],
      listWorkflows: async () => plain(workflows),
      getBacklog: async () => plain(data),
      syncBacklog: async () => plain(data),
      getSettings: async () => ({ setupDone: true, language: { interface: lang } }),
      setSettings: async (s) => ({ setupDone: true, ...s }),
      startRun: async () => (typeof started === 'function' ? started() : plain(started)),
    },
  });
  const drawerCalls = { openDrawer: [], startRun: [] };
  for (const name of ['openDrawer', 'startRun']) {
    const real = page.sandbox[name];
    if (typeof real !== 'function') continue;
    page.sandbox[name] = (...args) => { drawerCalls[name].push(JSON.stringify(args[0] ?? null)); return real(...args); };
  }
  page.run("showView('backlog')");
  await settle(30);
  return Object.assign(page, { drawerCalls });
}

/** Whether `el`, or an ancestor, is hidden (attribute, class, aria-hidden, display none, a closed <dialog>). */
function isHidden(el) {
  if (!el) return true;
  for (let n = el; n && n.nodeType === 1; n = n.parentNode) {
    if (n.hasAttribute('hidden') || n.classList.contains('hidden') || n.getAttribute('aria-hidden') === 'true' || n.style?.display === 'none') return true;
    if (n.localName === 'dialog' && !n.hasAttribute('open')) return true;
  }
  return false;
}

// The New issue drawer: the shown role="dialog" holding a textarea and the type radios (null when none is shown).
const newIssueDialog = (page) => page.document.querySelectorAll('[role="dialog"]')
  .find((d) => !isHidden(d) && d.querySelector('textarea') && d.querySelector('input[type="radio"]')) || null;

function headingOf(page, dialog) {
  if (!dialog) return '';
  const by = dialog.getAttribute('aria-labelledby');
  const labelled = by ? page.document.getElementById(by.split(/\s+/)[0]) : null;
  if (labelled) return textOf(labelled);
  const h = dialog.querySelector('h1, h2, h3');
  return h ? textOf(h) : String(dialog.getAttribute('aria-label') || '');
}

// The text a control is read by: its <label for>, else the label around it, else its aria-label.
function labelOf(dialog, control) {
  if (!control) return '';
  const forIt = control.id ? dialog.querySelectorAll('label').find((l) => l.getAttribute('for') === control.id) : null;
  if (forIt) return textOf(forIt);
  const around = control.closest('label');
  return around ? textOf(around) : String(control.getAttribute('aria-label') || '');
}

const buttonsOf = (dialog) => (dialog ? dialog.querySelectorAll('button').filter((b) => !isHidden(b)) : []);
const buttonNamed = (dialog, name) => buttonsOf(dialog).find((b) => textOf(b) === name) || null;
const radioLabelled = (dialog, name) => (dialog ? dialog.querySelectorAll('input[type="radio"]').find((r) => labelOf(dialog, r) === name) : null) || null;
const checkboxLabelled = (dialog, name) => (dialog ? dialog.querySelectorAll('input[type="checkbox"]').find((c) => labelOf(dialog, c).includes(name)) : null) || null;

async function openNewIssue(page) {
  const button = page.$('#btn-bl-new-issue');
  assert.equal(button === null, false, 'the Backlog shows its New issue button');
  button.click();
  await settle(30);
  return newIssueDialog(page);
}

async function click(el) {
  el.click();
  await settle(40);
}

// Fills the field, picks Fix, ticks Breaks compatibility (each step asserted, so a missing control says which).
async function fillFixBreaking(page, dialog) {
  const field = dialog.querySelector('textarea');
  page.dom.type(field, TASK);
  const fix = radioLabelled(dialog, 'Fix');
  assert.equal(fix === null, false, 'the Fix radio');
  await click(fix);
  const breaking = checkboxLabelled(dialog, 'Breaks compatibility');
  assert.equal(breaking === null, false, 'the Breaks compatibility checkbox');
  await click(breaking);
}

const startRunPayloads = (page) => page.callsTo('startRun').map((a) => plain(a[0] || {}));

test('#403 the Backlog\'s New issue is a primary button', async () => {
  const page = await backlog();
  const button = page.$('#btn-bl-new-issue');
  assert.deepEqual([button === null, button?.classList.contains('primary'), button?.classList.contains('ghost')], [false, true, false], String(button?.className));
});

test('#403 New issue opens a dialog headed "New issue", not the Start workflow drawer', async () => {
  const page = await backlog();
  const dialog = await openNewIssue(page);
  assert.equal(dialog === null, false, 'a shown role="dialog" with the New issue form');
  assert.equal(headingOf(page, dialog), 'New issue');
  assert.equal(textOf(dialog).includes('Start workflow'), false, textOf(dialog));
  assert.equal(page.$('#drawer').classList.contains('open'), false, 'the Start workflow drawer stays closed');
});

test('#403 the New issue dialog names the project and the backlog kind (local backlog)', async () => {
  const page = await backlog();
  const text = textOf(await openNewIssue(page));
  assert.deepEqual([text.includes('demo-app'), text.includes('local backlog')], [true, true], text);
});

test('#403 the New issue dialog has a textarea labelled "What needs to be done?"', async () => {
  const page = await backlog();
  const dialog = await openNewIssue(page);
  assert.equal(dialog === null, false, 'the New issue dialog');
  const label = dialog.querySelectorAll('label').find((l) => textOf(l) === 'What needs to be done?') || null;
  assert.equal(label === null, false, 'a <label> "What needs to be done?"');
  const forId = String(label.getAttribute('for') || '');
  const field = forId ? page.document.getElementById(forId) : label.querySelector('textarea');
  assert.deepEqual([field === null, field?.localName, dialog.contains(field)], [false, 'textarea', true]);
});

test('#403 the New issue dialog offers the type as radios Feature / Fix / Other of one group', async () => {
  const page = await backlog();
  const dialog = await openNewIssue(page);
  assert.equal(dialog === null, false, 'the New issue dialog');
  const radios = dialog.querySelectorAll('input[type="radio"]');
  const names = [...new Set(radios.map((r) => String(r.getAttribute('name') || '')))];
  assert.deepEqual(radios.map((r) => labelOf(dialog, r)), ['Feature', 'Fix', 'Other']);
  assert.deepEqual([names.length, names[0] !== ''], [1, true], names.join(','));
});

test('#403 the New issue dialog has a "Breaks compatibility" checkbox, unticked', async () => {
  const page = await backlog();
  const dialog = await openNewIssue(page);
  const box = checkboxLabelled(dialog, 'Breaks compatibility');
  assert.deepEqual([box === null, box?.checked], [false, false]);
});

test('#403 the workflow sits in a collapsed "How the issue is created" section with "Use another workflow"', async () => {
  const page = await backlog();
  const dialog = await openNewIssue(page);
  assert.equal(dialog === null, false, 'the New issue dialog');
  const details = dialog.querySelectorAll('details').find((d) => textOf(d.querySelector('summary')).includes('How the issue is created')) || null;
  if (details) {
    assert.deepEqual([details.open, textOf(details).includes('Use another workflow')], [false, true], textOf(details));
    return;
  }
  // or a disclosure button (aria-expanded) over the region it controls
  const toggle = dialog.querySelectorAll('[aria-expanded]').find((b) => textOf(b).includes('How the issue is created')) || null;
  assert.equal(toggle === null, false, 'a "How the issue is created" <details> or disclosure button');
  const region = page.document.getElementById(String(toggle.getAttribute('aria-controls') || ''));
  assert.deepEqual([toggle.getAttribute('aria-expanded'), textOf(region).includes('Use another workflow')], ['false', true]);
});

test('#403 the New issue dialog has exactly one primary button, "Create issue", plus "Create and write another" and Cancel', async () => {
  const page = await backlog();
  const dialog = await openNewIssue(page);
  assert.equal(dialog === null, false, 'the New issue dialog');
  const primaries = buttonsOf(dialog).filter((b) => b.classList.contains('primary')).map((b) => textOf(b));
  assert.deepEqual(primaries, ['Create issue']);
  const another = buttonNamed(dialog, 'Create and write another');
  assert.deepEqual([another === null, another?.classList.contains('primary')], [false, false]);
  assert.equal(buttonNamed(dialog, 'Cancel') === null, false, 'Cancel');
});

test('#403 Create issue starts the issue workflow through the Start drawer with the request, the type and breaking', async () => {
  const page = await backlog();
  const dialog = await openNewIssue(page);
  assert.equal(dialog === null, false, 'the New issue dialog');
  await fillFixBreaking(page, dialog);
  await click(buttonNamed(dialog, 'Create issue'));
  const opened = page.drawerCalls.openDrawer.map((s) => JSON.parse(s) || {}).map((o) => [o.workflow, o.project]);
  assert.deepEqual(opened, [['issue.yaml', 'p1']], 'through openDrawer, on the issue workflow and the project');
  const runs = startRunPayloads(page);
  assert.equal(runs.length, 1, JSON.stringify(runs));
  const { file, projectId, inputs = {} } = runs[0];
  assert.deepEqual([file, projectId, inputs.request, inputs.issue_type, inputs.breaking], ['issue.yaml', 'p1', TASK, 'fix', true]);
  // #39: a project with no repository sends no platform (until #403 checked on the Start drawer, 39-73 test)
  assert.equal(Boolean(inputs.git_platform), false, String(inputs.git_platform));
});

test('#403 Create issue on a GitHub project sends git_platform as New issue did', async () => {
  const page = await backlog({ project: GITHUB_PROJECT, data: GITHUB_BACKLOG });
  const dialog = await openNewIssue(page);
  assert.equal(dialog === null, false, 'the New issue dialog');
  await fillFixBreaking(page, dialog);
  await click(buttonNamed(dialog, 'Create issue'));
  const runs = startRunPayloads(page);
  assert.equal(runs.length, 1, JSON.stringify(runs));
  const { file, inputs = {} } = runs[0];
  assert.deepEqual([file, inputs.git_platform, inputs.request, inputs.issue_type, inputs.breaking], ['issue.yaml', 'gh', TASK, 'fix', true]);
});

test('#403 Cancel closes the New issue dialog and starts no run', async () => {
  const page = await backlog();
  const dialog = await openNewIssue(page);
  assert.equal(dialog === null, false, 'the New issue dialog');
  page.dom.type(dialog.querySelector('textarea'), TASK);
  const cancel = buttonNamed(dialog, 'Cancel');
  assert.equal(cancel === null, false, 'Cancel');
  await click(cancel);
  assert.deepEqual([newIssueDialog(page) === null, startRunPayloads(page).length], [true, 0]);
});

test('#403 Create and write another starts the run and keeps the dialog open with an empty field', async () => {
  const page = await backlog();
  const dialog = await openNewIssue(page);
  assert.equal(dialog === null, false, 'the New issue dialog');
  page.dom.type(dialog.querySelector('textarea'), TASK);
  const another = buttonNamed(dialog, 'Create and write another');
  assert.equal(another === null, false, 'Create and write another');
  await click(another);
  const runs = startRunPayloads(page);
  const still = newIssueDialog(page);
  assert.deepEqual(
    [runs.length, runs[0]?.file, runs[0]?.inputs?.request, still === null, String(still?.querySelector('textarea')?.value ?? '(none)')],
    [1, 'issue.yaml', TASK, false, ''],
  );
});

// Opens the dialog, cancels it, opens it again: the reopened dialog (each step asserted).
async function reopenNewIssue(page) {
  const first = await openNewIssue(page);
  assert.equal(first === null, false, 'the New issue dialog, first time');
  const cancel = buttonNamed(first, 'Cancel');
  assert.equal(cancel === null, false, 'Cancel');
  await click(cancel);
  assert.equal(newIssueDialog(page) === null, true, 'Cancel closed the dialog');
  const again = await openNewIssue(page);
  assert.equal(again === null, false, 'the New issue dialog, reopened');
  return again;
}

test('#403 reopened after Cancel, Create issue starts exactly one run', async () => {
  const page = await backlog();
  const dialog = await reopenNewIssue(page);
  await fillFixBreaking(page, dialog);
  await click(buttonNamed(dialog, 'Create issue'));
  const runs = startRunPayloads(page);
  assert.deepEqual([runs.length, runs[0]?.file, runs[0]?.inputs?.request], [1, 'issue.yaml', TASK], JSON.stringify(runs));
});

test('#403 reopened after Cancel, Create and write another starts exactly one run', async () => {
  const page = await backlog();
  const dialog = await reopenNewIssue(page);
  page.dom.type(dialog.querySelector('textarea'), TASK);
  const another = buttonNamed(dialog, 'Create and write another');
  assert.equal(another === null, false, 'Create and write another');
  await click(another);
  const runs = startRunPayloads(page);
  assert.deepEqual([runs.length, runs[0]?.file, runs[0]?.inputs?.request], [1, 'issue.yaml', TASK], JSON.stringify(runs));
});

test('#403 with no issue workflow in the workspace, Create issue starts no other workflow and keeps the dialog', async () => {
  const OTHER = { ...ISSUE_WORKFLOW, file: 'other.yaml', name: 'Other workflow' };
  const page = await backlog({ workflows: [OTHER] });
  const dialog = await openNewIssue(page);
  assert.equal(dialog === null, false, 'the New issue dialog');
  page.dom.type(dialog.querySelector('textarea'), TASK);
  await click(buttonNamed(dialog, 'Create issue'));
  const runs = startRunPayloads(page);
  const still = newIssueDialog(page);
  assert.deepEqual(
    [runs.length, still === null, String(still?.querySelector('textarea')?.value ?? '(none)')],
    [0, false, TASK],
    JSON.stringify(runs),
  );
});

test('#403 Create and write another on a base behind origin (#805) shows the base notice and keeps the text', async () => {
  const baseCheck = { base: 'main', behind: 2, state: 'behind', canUpdate: true };
  const page = await backlog({ started: { confirm: true, baseCheck } });
  const dialog = await openNewIssue(page);
  assert.equal(dialog === null, false, 'the New issue dialog');
  page.dom.type(dialog.querySelector('textarea'), TASK);
  const another = buttonNamed(dialog, 'Create and write another');
  assert.equal(another === null, false, 'Create and write another');
  await click(another);
  const notice = page.$('[data-testid="start-base-notice"]');
  // the request is not lost: the New issue dialog, when still shown, keeps it (the notice's choice starts it again)
  const kept = newIssueDialog(page);
  assert.deepEqual(
    [notice === null, isHidden(notice), String(kept ? kept.querySelector('textarea')?.value : TASK)],
    [false, false, TASK],
  );
});

// The text by which the focused element is read: a button's or summary's text, else its label (a short primitive).
const focusedName = (page, dialog) => {
  const el = page.document.activeElement;
  if (!el || !dialog || !dialog.contains(el)) return '(outside the dialog)';
  return el.localName === 'button' || el.localName === 'summary' ? textOf(el) : `${el.localName}:${labelOf(dialog, el)}`;
};

test('#403 with "How the issue is created" collapsed, Tab goes from its summary to Cancel and Shift+Tab back', async () => {
  const page = await backlog();
  const dialog = await openNewIssue(page);
  assert.equal(dialog === null, false, 'the New issue dialog');
  const summary = dialog.querySelectorAll('summary').find((s) => textOf(s).includes('How the issue is created')) || null;
  assert.equal(summary === null, false, 'the "How the issue is created" summary');
  assert.equal(summary.parentNode.open, false, 'the section starts collapsed');
  summary.focus();
  page.dom.keydown(summary, 'Tab');
  await settle(10);
  const afterTab = focusedName(page, dialog);
  const cancel = buttonNamed(dialog, 'Cancel');
  assert.equal(cancel === null, false, 'Cancel');
  cancel.focus();
  page.dom.keydown(cancel, 'Tab', { shiftKey: true });
  await settle(10);
  assert.deepEqual([afterTab, focusedName(page, dialog)], ['Cancel', textOf(summary)]);
});

test('#403 Cancel and reopen while a start is pending: the pending start neither closes nor clears the reopened dialog', async () => {
  let finish;
  const pending = new Promise((resolve) => { finish = resolve; });
  const page = await backlog({ started: () => pending });
  const first = await openNewIssue(page);
  assert.equal(first === null, false, 'the New issue dialog');
  page.dom.type(first.querySelector('textarea'), TASK);
  await click(buttonNamed(first, 'Create issue'));
  assert.equal(page.callsTo('startRun').length, 1, 'the start is under way');
  await click(buttonNamed(first, 'Cancel'));
  const again = await openNewIssue(page);
  assert.equal(again === null, false, 'the New issue dialog, reopened');
  const SECOND = 'A second request written while the first one starts';
  page.dom.type(again.querySelector('textarea'), SECOND);
  finish({ runId: 'r-403' });
  await settle(60);
  const still = newIssueDialog(page);
  assert.deepEqual([still === null, String(still?.querySelector('textarea')?.value ?? '(none)')], [false, SECOND]);
});

// The Backlog header's shown filled (primary) buttons and the Sync button's state, on the tab `tab` (board / epics).
async function headerOn(page, tab) {
  const tabButton = page.document.querySelector(`#bl-tabs [data-bl-tab="${tab}"]`);
  assert.equal(tabButton === null, false, `the ${tab} tab`);
  await click(tabButton);
  const head = page.$('#btn-bl-new-issue').closest('.page-head'); // the Backlog's own header (each view has one)
  const primaries = head.querySelectorAll('button.primary').filter((b) => !isHidden(b)).map((b) => textOf(b));
  const sync = page.$('#btn-bl-sync');
  return [tab, primaries, isHidden(sync), sync.classList.contains('primary'), textOf(sync)];
}

test('#403 on a project with a repository, New issue is the header\'s only filled button on Issues and Epics; Sync stays plain', async () => {
  const page = await backlog({ project: GITHUB_PROJECT, data: GITHUB_BACKLOG });
  const board = await headerOn(page, 'board');
  const epics = await headerOn(page, 'epics');
  assert.deepEqual([board, epics], [
    ['board', ['New issue'], false, false, 'Sync'],
    ['epics', ['New issue'], false, false, 'Sync'],
  ]);
});

test('#403 Create and write another then Cancel while the start is pending: the Start drawer is not left open', async () => {
  let finish;
  const pending = new Promise((resolve) => { finish = resolve; });
  const page = await backlog({ started: () => pending });
  const dialog = await openNewIssue(page);
  assert.equal(dialog === null, false, 'the New issue dialog');
  page.dom.type(dialog.querySelector('textarea'), TASK);
  await click(buttonNamed(dialog, 'Create and write another'));
  assert.equal(page.callsTo('startRun').length, 1, 'the start is under way');
  await click(buttonNamed(dialog, 'Cancel'));
  finish({ runId: 'r-403' });
  await settle(60);
  assert.deepEqual([newIssueDialog(page) === null, page.$('#drawer').classList.contains('open')], [true, false]);
});

const BEHIND = { confirm: true, baseCheck: { base: 'main', behind: 2, state: 'behind', canUpdate: true } };

test('#403 Create issue on a base behind origin (#805) hands over to the Start drawer\'s base question', async () => {
  const page = await backlog({ started: BEHIND });
  const dialog = await openNewIssue(page);
  assert.equal(dialog === null, false, 'the New issue dialog');
  page.dom.type(dialog.querySelector('textarea'), TASK);
  await click(buttonNamed(dialog, 'Create issue'));
  const notice = page.$('[data-testid="start-base-notice"]');
  assert.deepEqual(
    [newIssueDialog(page) === null, page.$('#drawer').classList.contains('open'), notice === null, isHidden(notice)],
    [true, true, false, false],
  );
});

test('#403 Cancel while the start is pending, then a base question (#805): the Start drawer stays open to ask it', async () => {
  let finish;
  const pending = new Promise((resolve) => { finish = resolve; });
  const page = await backlog({ started: () => pending });
  const dialog = await openNewIssue(page);
  assert.equal(dialog === null, false, 'the New issue dialog');
  page.dom.type(dialog.querySelector('textarea'), TASK);
  await click(buttonNamed(dialog, 'Create issue'));
  assert.equal(page.callsTo('startRun').length, 1, 'the start is under way');
  await click(buttonNamed(dialog, 'Cancel'));
  finish(plain(BEHIND));
  await settle(60);
  const notice = page.$('[data-testid="start-base-notice"]');
  assert.deepEqual([page.$('#drawer').classList.contains('open'), notice === null, isHidden(notice)], [true, false, false]);
});

test('#403 Create and write another, Cancel, reopen and Cancel again while the start is pending: no drawer is left open', async () => {
  let finish;
  const pending = new Promise((resolve) => { finish = resolve; });
  const page = await backlog({ started: () => pending });
  const first = await openNewIssue(page);
  assert.equal(first === null, false, 'the New issue dialog');
  page.dom.type(first.querySelector('textarea'), TASK);
  await click(buttonNamed(first, 'Create and write another'));
  assert.equal(page.callsTo('startRun').length, 1, 'the start is under way');
  await click(buttonNamed(first, 'Cancel'));
  const again = await openNewIssue(page);
  assert.equal(again === null, false, 'the New issue dialog, reopened');
  await click(buttonNamed(again, 'Cancel'));
  finish({ runId: 'r-403' });
  await settle(60);
  assert.deepEqual(
    [newIssueDialog(page) === null, page.$('#drawer').classList.contains('open'), page.callsTo('startRun').length],
    [true, false, 1],
  );
});

test('#403 in Português (Brasil) the New issue dialog is headed in pt-BR, not the English "New issue"', async (t) => {
  const page = await backlog({ lang: 'pt-BR' });
  t.after(() => { try { page.run('I18n.setLanguage("en")'); } catch { /* the page is gone */ } });
  const dialog = await openNewIssue(page);
  assert.equal(dialog === null, false, 'the New issue dialog');
  const heading = headingOf(page, dialog);
  assert.deepEqual([heading !== '', heading !== 'New issue'], [true, true], heading);
});
