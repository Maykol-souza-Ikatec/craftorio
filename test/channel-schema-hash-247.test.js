// #247 (step 9 of phase 2 of #172, acceptance tests written before the code): a schema hash per channel
// in packages/contract/contract.json, and a changed hash selects the screens that call the channel.
//
// Seams (scripts/contract.js, next to checkContract / moduleHash):
// - channelHash(entry): a hex hash of a contract entry's method, params and schema; the same for the same
//   entry (its own `hash` field ignored), another when its schema or params change;
// - `npm run contract` writes it as `hash` on every `channel` entry of contract.json; the contract's
//   overall hash (packages/engine/service/contract.js contractHash) and the connection check (speaks)
//   stay as today;
// - changedChannelScreens({ before, after, modules }): before / after are two contract.json contents,
//   modules a fronts/modules.json content; → the screen modules (layer screen_layer) that call a
//   channel whose hash differs between the two (or that is new), sorted by name, as
//   [{ screen, tests, methods }] (tests: the module's test folder, methods: its changed methods); the
//   test selection (step 6) runs those screens' tests, and only those.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const contract = () => require('../scripts/contract');
const manifest = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'packages', 'contract', 'contract.json'), 'utf8'));
const { contractHash } = require('../packages/engine/service/contract');

const ENTRY = {
  channel: 'board:get',
  method: 'getBoard',
  params: 'id',
  schema: {
    params: { type: 'string' },
    result: { type: 'object', properties: { id: { type: 'string' }, title: { type: 'string' } }, required: ['id'] },
  },
};
const copy = (v) => JSON.parse(JSON.stringify(v));

test('#247 channelHash is a hex string, the same for the same entry, its own hash field ignored', () => {
  const { channelHash } = contract();
  const a = channelHash(copy(ENTRY));
  assert.match(String(a), /^[0-9a-f]{8,}$/);
  assert.equal(channelHash(copy(ENTRY)), a);
  assert.equal(channelHash({ ...copy(ENTRY), hash: 'ffffffffffff' }), a);
});

test('#247 channelHash changes when the result schema, the params schema or the params change', () => {
  const { channelHash } = contract();
  const before = channelHash(copy(ENTRY));
  const required = copy(ENTRY);
  required.schema.result.required.push('title');
  assert.notEqual(channelHash(required), before, 'a new required result field');
  const typed = copy(ENTRY);
  typed.schema.result.properties.title = { type: 'number' };
  assert.notEqual(channelHash(typed), before, 'a result field type');
  const params = copy(ENTRY);
  params.schema.params = { type: 'number' };
  assert.notEqual(channelHash(params), before, 'the params schema');
  assert.notEqual(channelHash({ ...copy(ENTRY), params: ['id', 'data'] }), before, 'the params');
});

test('#247 every channel of contract.json carries its schema hash, current', () => {
  const { channelHash } = contract();
  const channels = manifest().entries.filter((e) => e.channel);
  assert.equal(channels.length > 400, true, `${channels.length} channels`);
  const stale = channels.filter((e) => e.hash !== channelHash(e)).map((e) => `${e.channel}: ${e.hash}`);
  assert.deepEqual(stale.slice(0, 10), [], `${stale.length} channel(s) without a current hash: run npm run contract`);
});

test('#247 the per-channel hashes leave the contract\'s overall hash and the connection check as today', () => {
  const { entries, hash } = manifest();
  assert.equal(entries.some((e) => e.channel && typeof e.hash === 'string'), true, 'contract.json has the channel hashes');
  const withoutHashes = entries.map(({ hash: _h, ...e }) => e);
  assert.equal(contractHash(withoutHashes), hash, 'the overall hash ignores the channel hashes');
  assert.equal(contractHash(entries), hash);
  assert.equal(contract().checkContract(), null, 'contract.json is current');
  const pkg = require('../packages/contract');
  assert.equal(pkg.hash, hash);
  assert.equal(pkg.speaks(hash), true, 'a client with the same hash connects');
  assert.equal(pkg.speaks('000000000000'), false, 'another hash is refused');
});

const MODULES = {
  screen_layer: 4,
  modules: {
    'base/page-api': { layer: 1, tests: 'packages/ui-kit/test/page-api', files: [], globals: [], channels: ['getBoard'] },
    'build/board': { layer: 4, tests: 'fronts/build/test/board', files: [], globals: [], channels: ['getBoard', 'listProjects'] },
    'plan/inbox': { layer: 4, tests: 'fronts/plan/test/inbox', files: [], globals: [], channels: ['listProjects', 'getInbox'] },
    'ai/agents': { layer: 4, tests: 'fronts/ai/test/agents', files: [], globals: [], channels: ['getBoard'] },
  },
};
const entries = (hashes) => ({
  hash: '000000000000',
  entries: [
    { channel: 'board:get', method: 'getBoard', hash: hashes.getBoard },
    { channel: 'inbox:get', method: 'getInbox', hash: hashes.getInbox },
    { channel: 'projects:list', method: 'listProjects', hash: hashes.listProjects },
  ],
});
const BEFORE = entries({ getBoard: 'aaaaaaaaaaaa', getInbox: 'bbbbbbbbbbbb', listProjects: 'cccccccccccc' });

test('#247 a changed channel hash selects every screen that calls the channel, and only those', () => {
  const after = entries({ getBoard: 'dddddddddddd', getInbox: 'bbbbbbbbbbbb', listProjects: 'cccccccccccc' });
  const selected = contract().changedChannelScreens({ before: BEFORE, after, modules: MODULES });
  assert.deepEqual(copy(selected), [
    { screen: 'ai/agents', tests: 'fronts/ai/test/agents', methods: ['getBoard'] },
    { screen: 'build/board', tests: 'fronts/build/test/board', methods: ['getBoard'] },
  ]);
});

test('#247 the same channel hashes select no screen', () => {
  assert.deepEqual(copy(contract().changedChannelScreens({ before: BEFORE, after: copy(BEFORE), modules: MODULES })), []);
});

test('#247 a channel new on the branch selects the screens that call it', () => {
  const before = { hash: BEFORE.hash, entries: BEFORE.entries.filter((e) => e.method !== 'getInbox') };
  const selected = contract().changedChannelScreens({ before, after: BEFORE, modules: MODULES });
  assert.deepEqual(copy(selected).map((s) => s.screen), ['plan/inbox']);
});

test('#247 docs/agents/testing/channel-tests.md says what a screen contract test checks', () => {
  const doc = fs.readFileSync(path.join(ROOT, 'docs', 'agents', 'testing', 'channel-tests.md'), 'utf8');
  assert.match(doc, /#247/);
  assert.match(doc, /contract\.test\.js/);
  assert.match(doc, /screen-contract/);
});
