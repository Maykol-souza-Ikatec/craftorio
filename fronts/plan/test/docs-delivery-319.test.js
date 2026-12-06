'use strict';
// #319 the Documents card's delivery data (packages/engine/fronts/plan/domains/docs.js withDelivery): a draft PR is
// still the agents' work (never "waiting for its merge"), and an item whose issues shipped in different releases
// shows the most recent one. listItems also gives the card's summary from the intent it already read.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const docs = require('@craftorio/engine/fronts/plan/domains/docs');

const backlog = (pulls) => ({
  issues: [
    { number: 10, state: 'OPEN', title: 'Epic' },
    { number: 11, state: 'CLOSED', pullRequests: pulls[11] || [] },
    { number: 12, state: 'CLOSED', pullRequests: pulls[12] || [] },
  ],
  epics: [{ number: 10, members: [11, 12] }],
});
const item = { item: '2026-12-06-x', issue: '#10', docs: [] };

test('withDelivery skips draft PRs and takes the first ready one', () => {
  const [onlyDraft] = docs.withDelivery([item], { backlog: backlog({ 11: [{ number: 5, draft: true }] }) });
  assert.equal(onlyDraft.pr, undefined);
  const [ready] = docs.withDelivery([item], { backlog: backlog({ 11: [{ number: 5, draft: true }], 12: [{ number: 6, url: 'u' }] }) });
  assert.deepEqual(ready.pr, { number: 6, state: 'open', url: 'u' });
});

test('withDelivery shows the most recent release once every issue shipped', () => {
  const releases = [
    { version: 'v1.3.0', date: '2026-12-04T00:00:00Z', issues: [{ number: 12 }] },
    { version: 'v1.2.0', date: '2026-12-01T00:00:00Z', issues: [{ number: 11 }] },
  ];
  assert.deepEqual(docs.withDelivery([item], { backlog: backlog({}), releases })[0].release, { version: 'v1.3.0' });
  const undated = releases.map(({ date, ...r }) => r).reverse();
  assert.deepEqual(docs.withDelivery([item], { backlog: backlog({}), releases: undated })[0].release, { version: 'v1.3.0' });
  assert.equal(docs.withDelivery([item], { backlog: backlog({}), releases: releases.slice(1) })[0].release, undefined);
});

test('withDelivery takes the release shipped last, not the highest version, for a backport', () => {
  // v1.2.1 is a backport released after v1.3.0: the dates decide, the semver only breaks a missing date
  const releases = [
    { version: 'v1.3.0', date: '2026-12-04T00:00:00Z', issues: [{ number: 11 }] },
    { version: 'v1.2.1', date: '2026-12-05T00:00:00Z', issues: [{ number: 12 }] },
  ];
  assert.deepEqual(docs.withDelivery([item], { backlog: backlog({}), releases })[0].release, { version: 'v1.2.1' });
  const oneUndated = [releases[0], { version: 'v1.2.1', issues: [{ number: 12 }] }];
  assert.deepEqual(docs.withDelivery([item], { backlog: backlog({}), releases: oneUndated })[0].release, { version: 'v1.3.0' });
});

test('listItems gives the intent\'s summary from the text it reads', () => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'docs-319-'));
  const folder = path.join(dir, 'docs', 'work', '2026-12-06-x');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'intent.md'), '---\nstatus: draft\n---\n# Intent: X\n\n## Problem\n\nThe row has no name.\n');
  const [it] = docs.listItems(dir);
  assert.equal(it.summary, 'The row has no name.');
  fs.rmSync(dir, { recursive: true, force: true });
});
