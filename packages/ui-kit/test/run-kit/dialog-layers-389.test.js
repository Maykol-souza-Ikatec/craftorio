// #389 (review round 1): the layers the shared dialog (packages/ui-kit/dialog.js) now drives, on the whole page
// (agent-chat-page-harness: index.html + every page script on mini-dom):
// - the Start drawer and the Supervisor drawer: opening one closes the other layers, Tab stays inside the open
//   drawer, and closing it from the backdrop (the focus lost to the body) gives the focus back to the opener;
// - the New session dialog (#sx-modal) and the workflow import dialog (#wf-import-modal): the focus moves in,
//   Tab stays inside, Esc closes and the focus returns to the button that opened it.
// Strings and booleans only in assertions.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadPage, settle } = require('../agent-chat-page-harness');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const isShown = (el) => !!el && !el.hidden && !el.classList.contains('hidden');

function keys(page) {
  const press = (key, extra = {}) => {
    const e = new page.dom.classes.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra });
    (page.document.activeElement || page.document.body).dispatchEvent(e);
    return e;
  };
  // Tab n times (and Shift+Tab n times): is the focus inside `el` after every press?
  const tabsStayIn = (el, n = 12) => {
    const outside = [];
    for (const shiftKey of [false, true]) {
      for (let i = 0; i < n; i++) {
        press('Tab', { shiftKey });
        const a = page.document.activeElement;
        if (!a || !el.contains(a)) outside.push(`${shiftKey ? 'Shift+' : ''}Tab ${i + 1}: ${a ? `${a.tagName}#${a.id}` : 'none'}`);
      }
    }
    return outside;
  };
  return { press, tabsStayIn };
}

// a button outside every layer, to open from and get the focus back
function opener(page) {
  const b = page.document.createElement('button');
  b.setAttribute('id', 'test-opener');
  b.setAttribute('type', 'button');
  page.document.body.appendChild(b);
  b.focus();
  return b;
}

const RUN = { runId: '20261207-000000-aaaaaaaa', workflow: 'feature', status: 'failed', error: 'step failed', mock: true };

async function openStart(page) {
  page.run('openDrawer()');
  await settle(20);
  await wait(250); // the drawer focuses its first field 200 ms after it opens
  await settle(5);
}

test('#389 Tab and Shift+Tab stay inside the open Start drawer', async () => {
  const page = await loadPage();
  opener(page);
  await openStart(page);
  const drawer = page.$('#drawer');
  assert.equal(drawer.classList.contains('open'), true);
  assert.equal(drawer.contains(page.document.activeElement), true, 'the focus is in the drawer');
  assert.deepEqual(keys(page).tabsStayIn(drawer), []);
});

test('#389 closing the Start drawer from its backdrop gives the focus back to the opener', async () => {
  const page = await loadPage();
  const b = opener(page);
  await openStart(page);
  page.document.activeElement.blur(); // a click on the backdrop leaves the focus on the body
  page.$('#drawer-backdrop').click();
  await settle(10);
  assert.equal(page.$('#drawer').classList.contains('open'), false, 'the drawer closed');
  assert.equal(page.document.activeElement === b, true, 'the opener has the focus back');
});

test('#389 opening the Supervisor drawer closes the Start drawer and an open modal', async () => {
  const page = await loadPage();
  await openStart(page);
  page.run(`openSupervisor(${JSON.stringify(RUN)})`);
  await settle(20);
  assert.equal(page.$('#sup-drawer').classList.contains('open'), true);
  assert.equal(page.$('#drawer').classList.contains('open'), false, 'the Start drawer closed');
  assert.equal(page.document.querySelectorAll('.modal').filter((m) => isShown(m) && m.id !== 'setup-modal').length, 0);
});

test('#389 opening the Start drawer closes the Supervisor drawer', async () => {
  const page = await loadPage();
  page.run(`openSupervisor(${JSON.stringify(RUN)})`);
  await settle(20);
  await openStart(page);
  assert.equal(page.$('#drawer').classList.contains('open'), true);
  assert.equal(page.$('#sup-drawer').classList.contains('open'), false);
});

test('#389 Tab stays inside the Supervisor drawer, and its backdrop gives the focus back to the opener', async () => {
  const page = await loadPage();
  const b = opener(page);
  page.run(`openSupervisor(${JSON.stringify(RUN)})`);
  await settle(20);
  await wait(250); // the drawer focuses its question 200 ms after it opens
  await settle(5);
  const sup = page.$('#sup-drawer');
  assert.equal(sup.contains(page.document.activeElement), true, 'the focus is in the drawer');
  assert.deepEqual(keys(page).tabsStayIn(sup), []);
  page.document.activeElement.blur();
  page.$('#sup-backdrop').click();
  await settle(10);
  assert.equal(sup.classList.contains('open'), false);
  assert.equal(page.document.activeElement === b, true, 'the opener has the focus back');
});

test('#389 New session (#sx-modal): the focus moves in, Tab stays inside, Esc closes and returns the focus to the button', async () => {
  const page = await loadPage({ api: { listCliSessions: async () => ({ sessions: [], providers: [{ id: 'claude', name: 'Claude Code', installed: true, models: [{ id: 'claude-sonnet-5-5', name: 'Sonnet 5.5', efforts: ['low', 'high'] }], efforts: ['low', 'high'] }] }) } });
  page.run("showView('sessions')");
  await settle(20);
  const button = page.$('#btn-sx-new');
  button.focus();
  button.click();
  await settle(20);
  const modal = page.$('#sx-modal');
  assert.equal(isShown(modal), true, 'the dialog opened');
  assert.equal(modal.contains(page.document.activeElement), true, 'the focus moved into the dialog');
  const k = keys(page);
  assert.deepEqual(k.tabsStayIn(modal), []);
  k.press('Escape');
  await settle(10);
  assert.equal(isShown(modal), false, 'Esc closed it');
  assert.equal(page.document.activeElement === button, true, 'the focus is back on New session');
});

test('#389 workflow import (#wf-import-modal): the focus moves in, Tab stays inside, Esc closes and returns the focus to the opener', async () => {
  const page = await loadPage();
  page.run("showView('workflows')");
  await settle(20);
  const b = opener(page);
  page.run("startWorkflowImport({ text: 'name: imported\\nsteps: []\\n' })");
  await settle(30);
  const modal = page.$('#wf-import-modal');
  assert.equal(isShown(modal), true, 'the dialog opened');
  assert.equal(modal.contains(page.document.activeElement), true, 'the focus moved into the dialog');
  const k = keys(page);
  assert.deepEqual(k.tabsStayIn(modal), []);
  k.press('Escape');
  await settle(10);
  assert.equal(isShown(modal), false, 'Esc closed it');
  assert.equal(page.document.activeElement === b, true, 'the opener has the focus back');
});
