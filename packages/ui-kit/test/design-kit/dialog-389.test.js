// #389: the shared dialog (packages/ui-kit/dialog.js, window.Dialog behind app.js's openModal / closeModal) on a
// small parsed DOM (test/mini-dom.js):
// - open moves the focus to the first field, else the title (made focusable); Tab and Shift+Tab cycle inside;
// - Esc closes it (through its [data-dialog-cancel] button when it has one) and the focus returns to the opener;
// - opening a modal closes the other open one and the Start drawer; a `data-dialog-stack` modal (the confirm) stacks
//   over it and gives the focus back to the dialog below; the Setup is never closed by another dialog.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createDom } = require('../mini-dom');

const PAGE = `
  <button id="opener">open</button>
  <aside id="drawer"><button id="drawer-btn">new</button></aside>
  <div id="form-modal" class="modal hidden" role="dialog" aria-modal="true" aria-labelledby="form-title">
    <form class="modal-card"><h3 id="form-title">Form</h3>
      <input id="f-name" type="text" /><select id="f-kind"><option>a</option></select>
      <button type="button" id="f-cancel" data-dialog-cancel>Cancel</button><button type="button" id="f-ok">OK</button>
    </form>
  </div>
  <div id="info-modal" class="modal hidden" role="dialog" aria-modal="true" aria-labelledby="info-title">
    <div class="modal-card"><h3 id="info-title">Info</h3><button type="button" id="i-close">Close</button></div>
  </div>
  <div id="confirm-modal" class="modal hidden" data-dialog-stack role="dialog" aria-modal="true" aria-labelledby="c-title">
    <div class="modal-card"><h3 id="c-title">Sure?</h3><button type="button" id="c-no" data-dialog-cancel>No</button></div>
  </div>
  <div id="setup-modal" class="modal hidden"><div class="modal-card"><h2>Setup</h2><button id="s-next">Next</button></div></div>`;

function page() {
  const sandbox = { console, setTimeout, clearTimeout };
  const dom = createDom({ window: sandbox });
  Object.assign(sandbox, { window: sandbox, document: dom.document }, dom.classes);
  const doc = dom.document;
  doc.body.innerHTML = PAGE;
  const drawerCalls = [];
  vm.createContext(sandbox);
  // the Start drawer's close comes through the actions registry (actions.js), as start-drawer.js registers it
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'actions.js'), 'utf8'), sandbox, { filename: 'actions.js' });
  sandbox.Actions.register('closeDrawer', () => { drawerCalls.push('close'); doc.getElementById('drawer').classList.remove('open'); });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'dialog.js'), 'utf8'), sandbox, { filename: 'dialog.js' });
  const $ = (sel) => doc.querySelector(sel);
  const key = (k, extra = {}) => {
    const e = new dom.classes.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...extra });
    (doc.activeElement || doc.body).dispatchEvent(e);
    return e;
  };
  const opener = $('#opener');
  opener.focus();
  return { D: sandbox.Dialog, doc, $, key, opener, drawerCalls, active: () => doc.activeElement };
}

const hidden = (el) => el.classList.contains('hidden');

test('open moves the focus to the first field; Tab and Shift+Tab cycle inside the dialog', () => {
  const p = page();
  p.D.open(p.$('#form-modal'));
  assert.equal(hidden(p.$('#form-modal')), false);
  assert.equal(p.active().id, 'f-name', 'the first field takes the focus');
  const order = [];
  for (let i = 0; i < 4; i++) { assert.equal(p.key('Tab').defaultPrevented, true); order.push(p.active().id); }
  assert.deepEqual(order, ['f-kind', 'f-cancel', 'f-ok', 'f-name'], 'Tab wraps from the last control to the first');
  p.key('Tab', { shiftKey: true });
  assert.equal(p.active().id, 'f-ok', 'Shift+Tab from the first control goes to the last');
});

test('a dialog without fields focuses its title, made focusable', () => {
  const p = page();
  p.D.open(p.$('#info-modal'));
  assert.equal(p.active().id, 'info-title');
  assert.equal(p.$('#info-title').getAttribute('tabindex'), '-1');
});

test('Esc closes the dialog (through its cancel button) and the focus returns to the opener', () => {
  const p = page();
  let cancelled = 0;
  p.$('#f-cancel').onclick = () => { cancelled++; p.D.close(p.$('#form-modal')); };
  p.D.open(p.$('#form-modal'));
  p.key('Escape');
  assert.equal(cancelled, 1, 'the cancel button answered the Esc');
  assert.equal(hidden(p.$('#form-modal')), true);
  assert.equal(p.active(), p.opener, 'the opener has the focus back');
  assert.equal(p.D.isOpen(p.$('#form-modal')), false);
});

test('close gives the focus back; a dialog without a cancel button closes on Esc too', () => {
  const p = page();
  p.D.open(p.$('#info-modal'));
  p.key('Escape');
  assert.equal(hidden(p.$('#info-modal')), true);
  assert.equal(p.active(), p.opener);
});

test('one overlay at a time: opening a modal closes the other one and the Start drawer', () => {
  const p = page();
  p.$('#drawer').classList.add('open');
  p.D.open(p.$('#info-modal'));
  assert.deepEqual(p.drawerCalls, ['close'], 'the Start drawer closed');
  p.D.open(p.$('#form-modal'));
  assert.equal(hidden(p.$('#info-modal')), true, 'the first modal closed');
  assert.equal(p.doc.querySelectorAll('.modal:not(.hidden)').length, 1);
});

test('the confirm stacks over a dialog and gives the focus back to it; the Setup stays open', () => {
  const p = page();
  p.$('#setup-modal').classList.remove('hidden');
  p.D.open(p.$('#form-modal'));
  assert.equal(hidden(p.$('#setup-modal')), false, 'the Setup is never closed by another dialog');
  p.$('#f-ok').focus();
  p.$('#c-no').onclick = () => p.D.close(p.$('#confirm-modal')); // as app.js's confirmDialog answers No
  p.D.open(p.$('#confirm-modal'));
  assert.equal(hidden(p.$('#form-modal')), false, 'the dialog below stays open');
  p.key('Escape');
  assert.equal(hidden(p.$('#confirm-modal')), true);
  assert.equal(hidden(p.$('#form-modal')), false, 'one Esc closes only the dialog on top');
  assert.equal(p.active().id, 'f-ok', 'the focus is back in the dialog below');
});

test('Esc goes through the cancel button and respects its veto (a guarded Cancel keeps the dialog open)', () => {
  const p = page();
  p.$('#f-cancel').onclick = () => { /* busy: the guard returns without closing */ };
  p.D.open(p.$('#form-modal'));
  p.key('Escape');
  assert.equal(hidden(p.$('#form-modal')), false, 'the dialog stays open while its Cancel refuses');
  assert.equal(p.D.isOpen(p.$('#form-modal')), true);
});

test('a non-modal panel (aria-modal="false") is only shown: nothing else closes and Tab is not held', () => {
  const p = page();
  p.D.open(p.$('#info-modal'));
  p.$('#form-modal').setAttribute('aria-modal', 'false');
  p.D.open(p.$('#form-modal'));
  assert.equal(hidden(p.$('#form-modal')), false);
  assert.equal(hidden(p.$('#info-modal')), false, 'the dialog below stays open');
  assert.equal(p.D.isOpen(p.$('#form-modal')), false, 'the panel is not on the dialog stack');
});
