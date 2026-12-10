// #548: a roadmap item whose run ended partial (tasks of the issue not done) pauses the roadmap like a failure, with
// its own banner (packages/engine/domains/roadmap/roadmap-text.js pausedBanner, catalog roadmap_text.paused_partial*);
// a parked partial item never holds its stage (packages/engine/domains/roadmap/roadmap.js advance).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pausedBanner } = require('../../domains/roadmap/roadmap-text');
const roadmaps = require('../../domains/roadmap/roadmap');
const en = require(path.join(__dirname, '../../../shared/i18n/en.json'));

const fill = (text, params) => text.replace(/\{(\w+)\}/g, (_, k) => String(params[k]));

const mkItem = (id, number, over = {}) => ({
  id, workflow: 'refactor.yaml', workflowName: 'refactor', inputs: {}, mock: false,
  number, url: `https://x/${number}`, title: `#${number}`, body: '', knownPullRequests: [],
  status: 'planned', runId: null, runs: [], error: null, ...over,
});
const mkRoadmap = (stages, over = {}) => ({ state: 'running', simulated: false, error: null, pausedBy: null, updatedAt: null, stages, ...over });

test('pausedBanner: a partial item without an error gives roadmap_text.paused_partial and its English text', () => {
  const b = pausedBanner('Stage 1', '#7', { status: 'partial' });
  assert.equal(b.errorKey, 'roadmap_text.paused_partial');
  assert.deepEqual(b.errorParams, { stage: 'Stage 1', items: '#7' });
  assert.equal(b.error, 'Stage 1: #7 ended with tasks not done. Resume its run, retry or skip the item, or stop the roadmap.');
  assert.equal(b.error, fill(en['roadmap_text.paused_partial'], b.errorParams));
});

test('pausedBanner: a partial item with an error gives roadmap_text.paused_partial_error, the error at the end', () => {
  const b = pausedBanner('Layers', '#240', { status: 'partial', error: 'Not done: the rule.' });
  assert.equal(b.errorKey, 'roadmap_text.paused_partial_error');
  assert.deepEqual(b.errorParams, { stage: 'Layers', items: '#240', error: 'Not done: the rule.' });
  assert.equal(b.error, 'Layers: #240 ended with tasks not done. Resume its run, retry or skip the item, or stop the roadmap. Not done: the rule.');
  assert.equal(b.error, fill(en['roadmap_text.paused_partial_error'], b.errorParams));
});

test('pausedBanner: a failed item keeps the failed keys', () => {
  assert.equal(pausedBanner('S', '#1', { status: 'failed' }).errorKey, 'roadmap_text.paused_failed');
  assert.equal(pausedBanner('S', '#1', { status: 'failed', error: 'x' }).errorKey, 'roadmap_text.paused_failed_error');
});

test('advance: an item whose run ended partial pauses the roadmap with the partial banner and starts nothing', () => {
  const roadmap = mkRoadmap([
    { id: 's1', name: 'Layers', items: [mkItem('a', 240, { status: 'running', runId: 'r1', runs: ['r1'] })] },
    { id: 's2', items: [mkItem('b', 241)] },
  ]);
  const runOf = () => ({ status: 'partial', error: 'Not done: the rule.', missingTasks: ['the rule'] });
  const { roadmap: r, start } = roadmaps.advance(roadmap, { runOf });
  assert.equal(r.state, 'paused');
  assert.equal(r.pausedBy, 'a');
  assert.equal(r.errorKey, 'roadmap_text.paused_partial_error');
  assert.match(r.error, /^Layers: .*240.* ended with tasks not done\./);
  assert.deepEqual(start.map((x) => x.id), []);
  const item = r.stages[0].items[0];
  assert.equal(item.status, 'partial');
  assert.deepEqual(item.missingTasks, ['the rule']);
});

test('advance: a parked item whose run ended partial never pauses the roadmap: the next stage starts', () => {
  const parked = { at: '2026-12-09T10:00:00.000Z', gate: 'review' };
  const roadmap = mkRoadmap([
    { id: 's1', name: 'Layers', items: [mkItem('a', 240, { status: 'parked', runId: 'r1', runs: ['r1'], parked })] },
    { id: 's2', items: [mkItem('b', 241)] },
  ]);
  const runOf = () => ({ status: 'partial', error: 'Not done: the rule.', missingTasks: ['the rule'] });
  const { roadmap: r, start } = roadmaps.advance(roadmap, { runOf });
  assert.equal(r.state, 'running');
  assert.equal(r.pausedBy, null);
  assert.deepEqual(start.map((x) => x.id), ['b']);
  const item = r.stages[0].items[0];
  assert.equal(item.status, 'partial');
  assert.deepEqual(item.missingTasks, ['the rule'], 'the parked partial item keeps its missing tasks as data');
});
