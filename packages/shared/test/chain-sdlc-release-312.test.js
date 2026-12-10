// #312: a shipped release chains sdlc-release once per initiative whose issues it holds, so the
// initiative reaches Released on its own; a held release or a failed deploy starts nothing.
// The interface these tests assume, in packages/shared/chain-model.js (the service applies it when a
// release run ends; the engine finds the items with packages/engine/domains/releases releaseItems):
// - releaseThens({ status, version, items }) → an array of `then`s, one per item:
//   { action: 'workflow', workflow: 'sdlc-release.yaml', inputs: { item, version }, ... }.
//   `status`: the release run's status ('success' once Ship is accepted and the tag pushed;
//   'cancelled' for a Hold; 'failed' for a failed deploy / release CI). `items`: the initiatives
//   (items with an intent) whose `issues:` hold an issue of the release, as item names.
//   Anything but a success, or no item, gives [].
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => require('@craftorio/shared/chain-model');
const fileOf = (w) => String(w || '').split(/[\\/]/).pop();
const ITEMS = ['2026-12-05-workflows-by-intent', '2026-12-03-craftorio-docs'];

test('#312 releaseThens: a shipped release chains one sdlc-release per initiative, with the version as input', () => {
  const { releaseThens } = load();
  assert.equal(typeof releaseThens, 'function', 'chain-model exports releaseThens');
  const thens = releaseThens({ status: 'success', version: '1.9.0', items: ITEMS });
  assert.equal(Array.isArray(thens), true, 'an array of thens');
  assert.deepEqual(
    thens.map((t) => [t?.action, fileOf(t?.workflow), t?.inputs?.item, t?.inputs?.version]),
    [
      ['workflow', 'sdlc-release.yaml', '2026-12-05-workflows-by-intent', '1.9.0'],
      ['workflow', 'sdlc-release.yaml', '2026-12-03-craftorio-docs', '1.9.0'],
    ],
  );
});

test('#312 releaseThens: each then is a valid chain (normalizeThen keeps it)', () => {
  const { releaseThens, normalizeThen } = load();
  assert.equal(typeof releaseThens, 'function', 'chain-model exports releaseThens');
  for (const t of releaseThens({ status: 'success', version: '1.9.0', items: ITEMS })) {
    const n = normalizeThen(t);
    assert.deepEqual([n?.action, fileOf(n?.workflow), n?.inputs?.item, n?.inputs?.version], ['workflow', 'sdlc-release.yaml', t.inputs.item, '1.9.0']);
  }
});

test('#312 releaseThens: a held release (cancelled), a failed deploy or a stopped run starts nothing', () => {
  const { releaseThens } = load();
  assert.equal(typeof releaseThens, 'function', 'chain-model exports releaseThens');
  for (const status of ['cancelled', 'failed', 'stopped', '', undefined]) {
    assert.deepEqual(releaseThens({ status, version: '1.9.0', items: ITEMS }), [], String(status));
  }
});

test('#312 releaseThens: a release with only issue-only items (no initiative) chains nothing', () => {
  const { releaseThens } = load();
  assert.equal(typeof releaseThens, 'function', 'chain-model exports releaseThens');
  assert.deepEqual(releaseThens({ status: 'success', version: '1.9.0', items: [] }), []);
  assert.deepEqual(releaseThens({ status: 'success', version: '1.9.0' }), [], 'no items given');
});

test('#312 releaseThens: a release without a version chains nothing', () => {
  const { releaseThens } = load();
  assert.equal(typeof releaseThens, 'function', 'chain-model exports releaseThens');
  assert.deepEqual(releaseThens({ status: 'success', version: '', items: ITEMS }), []);
});

test('#312 releaseThens: an item named twice or an invalid item name is chained at most once / never', () => {
  const { releaseThens } = load();
  assert.equal(typeof releaseThens, 'function', 'chain-model exports releaseThens');
  const thens = releaseThens({ status: 'success', version: '1.9.0', items: ['2026-12-03-craftorio-docs', '2026-12-03-craftorio-docs', '../escape'] });
  assert.deepEqual(thens.map((t) => t?.inputs?.item), ['2026-12-03-craftorio-docs']);
});
