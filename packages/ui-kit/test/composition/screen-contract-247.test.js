// #247 (step 9 of phase 2 of #172, acceptance tests written before the code): a contract test per screen
// against the channels it calls. Owner's decision (2026-12-02): the contract between a screen and its
// channels is packages/contract's entries.
//
// Seams (packages/ui-kit/test/helpers/screen-contract.js, new):
// - checkScreenChannels(screen, { root } = {}): the problems of a screen module of fronts/modules.json
//   (root: the repository, default this checkout), one string per `window.api` method its files call that
//   packages/contract/contract.json has no entry for, naming the screen, the file and the method; [] when
//   every method exists;
// - checkFakeAnswers(screen, answers, { root } = {}): answers is [{ test, method, value }] (the fake answers
//   the screen's page tests gave, as the harness records them); one string per answer outside its
//   channel's schema.result, naming the test and the field; [] when all match (a channel without a result
//   schema accepts anything).
// And every screen module (the layer screen_layer of fronts/modules.json) has <tests>/contract.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const helper = () => require('../helpers/screen-contract');

const SCREEN = 'fixture/board';
const SCREEN_FILE = 'fronts/fixture/views/board/board.js';

const CONTRACT = {
  hash: '000000000000',
  entries: [
    { channel: 'projects:list', method: 'listProjects', schema: { result: { type: 'array' } } },
    {
      channel: 'board:get',
      method: 'getBoard',
      params: 'id',
      schema: {
        result: {
          type: 'object',
          properties: { id: { type: 'string' }, title: { type: 'string' } },
          required: ['id', 'title'],
        },
      },
    },
    { channel: 'board:free', method: 'getFreeform' },
  ],
};

// a repository with one screen module whose file holds `source`
function fixtureRoot(t, source) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'screen-contract-247-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  };
  write('fronts/modules.json', `${JSON.stringify({
    screen_layer: 4,
    modules: {
      [SCREEN]: { layer: 4, tests: 'fronts/fixture/test/board', files: [SCREEN_FILE], globals: [], channels: ['getBoard', 'listProjects'] },
    },
  }, null, 1)}\n`);
  write('packages/contract/contract.json', `${JSON.stringify(CONTRACT, null, 1)}\n`);
  write(SCREEN_FILE, source);
  return root;
}

const KNOWN_ONLY = [
  'async function loadBoard(id) {',
  '  const projects = await window.api.listProjects();',
  '  const board = await window.api.getBoard(id);',
  '  return { projects, board };',
  '}',
  '',
].join('\n');

test('#247 a screen calling only methods of the contract has no channel problem', (t) => {
  const root = fixtureRoot(t, KNOWN_ONLY);
  assert.deepEqual(helper().checkScreenChannels(SCREEN, { root }), []);
});

test('#247 a screen calling a window.api method the contract does not have fails, naming the screen, the file and the method', (t) => {
  const root = fixtureRoot(t, `${KNOWN_ONLY}function archive(id) { return window.api.archiveBoardForever(id); }\n`);
  const problems = helper().checkScreenChannels(SCREEN, { root });
  assert.equal(Array.isArray(problems), true);
  assert.equal(problems.length, 1, JSON.stringify(problems));
  const [problem] = problems;
  assert.equal(typeof problem, 'string');
  assert.match(problem, /fixture\/board/, 'names the screen');
  assert.match(problem, /fronts\/fixture\/views\/board\/board\.js/, 'names the file');
  assert.match(problem, /archiveBoardForever/, 'names the method');
  assert.doesNotMatch(problem, /getBoard|listProjects/, 'only the unknown method');
});

test('#247 fake answers that match their channels\' result schemas have no problem', (t) => {
  const root = fixtureRoot(t, KNOWN_ONLY);
  const answers = [
    { test: 'shows the board', method: 'getBoard', value: { id: 'b1', title: 'Board' } },
    { test: 'shows the board', method: 'listProjects', value: [] },
    { test: 'any value for a channel without a result schema', method: 'getFreeform', value: { anything: 1 } },
  ];
  assert.deepEqual(helper().checkFakeAnswers(SCREEN, answers, { root }), []);
});

test('#247 a fake answer that misses a required field fails, naming the test and the field', (t) => {
  const root = fixtureRoot(t, KNOWN_ONLY);
  const answers = [
    { test: 'shows the board', method: 'getBoard', value: { id: 'b1', title: 'Board' } },
    { test: 'shows an untitled board', method: 'getBoard', value: { id: 'b2' } },
  ];
  const problems = helper().checkFakeAnswers(SCREEN, answers, { root });
  assert.equal(problems.length, 1, JSON.stringify(problems));
  const [problem] = problems;
  assert.equal(typeof problem, 'string');
  assert.match(problem, /shows an untitled board/, 'names the test');
  assert.match(problem, /title/, 'names the missing field');
  assert.match(problem, /getBoard|board:get/, 'names the channel');
});

test('#247 a fake answer of the wrong type for a field fails, naming the test and the field', (t) => {
  const root = fixtureRoot(t, KNOWN_ONLY);
  const answers = [{ test: 'numbered board', method: 'getBoard', value: { id: 7, title: 'Board' } }];
  const problems = helper().checkFakeAnswers(SCREEN, answers, { root });
  assert.equal(problems.length, 1, JSON.stringify(problems));
  assert.match(problems[0], /numbered board/);
  assert.match(problems[0], /\bid\b/);
});

const modulesMap = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'fronts', 'modules.json'), 'utf8'));
const screens = () => {
  const map = modulesMap();
  return Object.entries(map.modules).filter(([, m]) => m.layer === map.screen_layer);
};

test('#247 every screen module has a contract test in its test folder', () => {
  const list = screens();
  assert.equal(list.length > 20, true, `${list.length} screen modules`);
  const missing = list
    .filter(([, m]) => !fs.existsSync(path.join(ROOT, m.tests, 'contract.test.js')))
    .map(([name, m]) => `${name}: ${m.tests}/contract.test.js`);
  assert.deepEqual(missing, []);
});

test('#247 every screen of this checkout calls only methods of packages/contract', () => {
  const problems = screens().flatMap(([name]) => helper().checkScreenChannels(name));
  assert.deepEqual(problems, []);
});
