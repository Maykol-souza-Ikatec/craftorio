// #257: the shared read-only file view (packages/ui-kit/file-view.js) as a dialog, driven through FileView.open
// on a small parsed DOM (test/mini-dom.js) with a fake api.readProjectFile (the system boundary):
// - Esc and a click on the overlay close it, a click inside the card does not; the focus returns to the opener;
// - Tab and Shift+Tab stay inside the dialog (its close and its code area);
// - the analysis's version not read (atCommit false) says so, alone or with the file gone;
// - the severity badge carries the caller's sev-* class (project.css's colours, decision #154);
// - CRLF text reads one line per row, the final newline is no line; a read that answers after another open is dropped.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox');
const { createDom, textOf } = require('../mini-dom');

const EN = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'shared', 'i18n', 'en.json'), 'utf8'));
const TEXT = 'one\ntwo\nthree\nfour\nfive\n';

// a page with an opener button and the file view; `answers` per file: an object or a promise
function page(answers = {}) {
  const calls = [];
  const sandbox = { console, setTimeout, clearTimeout };
  const dom = createDom({ window: sandbox });
  Object.assign(sandbox, { window: sandbox, document: dom.document }, dom.classes);
  sandbox.esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  sandbox.errMsg = (e) => String(e?.message || e);
  sandbox.api = {
    readProjectFile: (projectId, file, opts) => {
      calls.push({ projectId, file, commit: opts?.commit ?? null });
      const a = answers[file];
      return Promise.resolve(a === undefined ? { file, text: TEXT, changed: false, atCommit: true } : a);
    },
  };
  withI18n(sandbox);
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'file-view.js'), 'utf8'), sandbox, { filename: 'file-view.js' });
  const doc = dom.document;
  doc.body.innerHTML = '<button id="opener">open</button>';
  const opener = doc.getElementById('opener');
  opener.focus();
  const view = () => doc.querySelector('[data-testid="file-view"]');
  const key = (el, k, extra = {}) => { const e = new dom.classes.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...extra }); el.dispatchEvent(e); return e; };
  const click = (el) => el.dispatchEvent(new dom.classes.MouseEvent('click', { bubbles: true, cancelable: true }));
  return { FV: sandbox.FileView, doc, opener, view, key, click, calls, active: () => doc.activeElement };
}

const settle = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); };
const open = async (p, opts = {}) => { p.FV.open({ projectId: 'p1', file: 'src/a.js', commit: 'abc1234', ranges: ['2-3'], ...opts }); await settle(); };
const testid = (el) => (el && el.getAttribute ? el.getAttribute('data-testid') : null);

test('#257 Esc closes the file view and gives the focus back to what opened it', async () => {
  const p = page();
  await open(p);
  assert.equal(p.view() !== null, true, 'open');
  p.key(p.active(), 'Escape');
  assert.equal(p.view() === null, true, 'closed by Esc');
  assert.equal(p.FV.isOpen(), false);
  assert.equal(p.active() === p.opener, true, `focus back on the opener, now on ${p.active()?.localName}`);
});

test('#257 a click on the overlay closes the file view; a click inside the card does not', async () => {
  const p = page();
  await open(p);
  p.click(p.view().querySelector('[data-testid="file-view-code"]'));
  assert.equal(p.view() !== null, true, 'a click on the code keeps it open');
  p.click(p.view().querySelector('[data-testid="file-view-path"]'));
  assert.equal(p.view() !== null, true, 'a click on the path keeps it open');
  p.click(p.view());
  assert.equal(p.view() === null, true, 'a click on the overlay closes it');
  assert.equal(p.active() === p.opener, true, 'focus back on the opener');
});

test('#257 the close button gives the focus back to the opener', async () => {
  const p = page();
  await open(p);
  p.click(p.view().querySelector('[data-testid="file-view-close"]'));
  assert.equal(p.view() === null, true);
  assert.equal(p.active() === p.opener, true);
});

test('#257 Tab and Shift+Tab stay inside the file view', async () => {
  const p = page();
  await open(p);
  const visited = [];
  for (let i = 0; i < 4; i++) {
    const e = p.key(p.active(), 'Tab');
    assert.equal(e.defaultPrevented, true, 'the browser does not move the focus out');
    visited.push(testid(p.active()));
    assert.equal(p.view().contains(p.active()), true, `Tab ${i + 1} stays inside, on ${testid(p.active())}`);
  }
  assert.equal(visited.includes('file-view-close') && visited.includes('file-view-code'), true, `visits the close and the code: ${visited.join(', ')}`);
  for (let i = 0; i < 3; i++) {
    p.key(p.active(), 'Tab', { shiftKey: true });
    assert.equal(p.view().contains(p.active()), true, `Shift+Tab ${i + 1} stays inside, on ${testid(p.active())}`);
  }
});

test('#257 the analysis\'s version not read (atCommit false) says so instead of "changed"', async () => {
  const p = page({ 'src/a.js': { file: 'src/a.js', text: TEXT, changed: false, atCommit: false } });
  await open(p);
  const note = p.view().querySelector('[data-testid="file-view-unread"]');
  assert.equal(note !== null, true, 'data-testid="file-view-unread"');
  assert.equal(textOf(note), EN['file_view.unread']);
  assert.equal(p.view().querySelector('[data-testid="file-view-changed"]') === null, true);
  assert.equal(p.view().querySelector('[data-testid="file-view-missing"]') === null, true);
});

test('#257 a file gone whose analysis version was not read either says both in the missing note', async () => {
  const p = page({ 'src/a.js': { file: 'src/a.js', text: '', changed: false, atCommit: false, missing: true } });
  await open(p);
  const note = p.view().querySelector('[data-testid="file-view-missing"]');
  assert.equal(note !== null, true, 'data-testid="file-view-missing"');
  assert.equal(textOf(note), EN['file_view.missing_unread']);
  assert.equal(p.view().querySelector('[data-testid="file-view-unread"]') === null, true, 'one note, not two');
});

test('#257 a file gone that the analysis read shows its lines with the plain missing note', async () => {
  const p = page({ 'src/a.js': { file: 'src/a.js', text: TEXT, changed: false, atCommit: true, missing: true } });
  await open(p);
  assert.equal(textOf(p.view().querySelector('[data-testid="file-view-missing"]')), EN['file_view.missing']);
  assert.equal(p.view().querySelectorAll('[data-testid="file-view-line"]').length, 5);
});

test('#257 the severity badge carries the caller\'s sev-* class for project.css\'s colours', async () => {
  const p = page();
  await open(p, { context: { title: 'T', kind: 'missing-abstraction', severity: 'High', severityClass: 'sev-high' } });
  const badge = p.view().querySelector('[data-testid="file-view-severity"]');
  assert.equal(badge !== null, true);
  assert.equal(badge.classList.contains('fv-sev'), true, `class: ${badge.getAttribute('class')}`);
  assert.equal(badge.classList.contains('sev-high'), true, `class: ${badge.getAttribute('class')}`);
  assert.equal(textOf(badge), 'High');
});

test('#257 CRLF text reads one line per row and the final newline is no line', async () => {
  const p = page({ 'src/a.js': { file: 'src/a.js', text: 'a\r\nb\r\nc\r\n', changed: false, atCommit: true } });
  await open(p, { ranges: ['2'] });
  const lines = [...p.view().querySelectorAll('[data-testid="file-view-line"]')];
  assert.deepEqual(lines.map((el) => textOf(el.querySelector('.fv-text'))), ['a', 'b', 'c']);
  assert.deepEqual(lines.filter((el) => el.getAttribute('data-marked') !== null).map((el) => el.getAttribute('data-line')), ['2']);
});

test('#257 a read that answers after another file was opened is dropped', async () => {
  let release;
  const slow = new Promise((r) => { release = r; });
  const p = page({ 'src/slow.js': slow, 'src/fast.js': { file: 'src/fast.js', text: 'fast\n', changed: false, atCommit: true } });
  p.FV.open({ projectId: 'p1', file: 'src/slow.js', commit: 'abc1234', ranges: [] });
  p.FV.open({ projectId: 'p1', file: 'src/fast.js', commit: 'abc1234', ranges: [] });
  await settle();
  release({ file: 'src/slow.js', text: 'slow\n', changed: true, atCommit: true });
  await settle();
  assert.equal(p.doc.querySelectorAll('[data-testid="file-view"]').length, 1, 'one file view');
  assert.equal(textOf(p.view().querySelector('[data-testid="file-view-path"]')), 'src/fast.js');
  assert.deepEqual([...p.view().querySelectorAll('.fv-text')].map(textOf), ['fast']);
  assert.equal(p.view().querySelector('[data-testid="file-view-changed"]') === null, true, 'the slow answer drew nothing');
});
