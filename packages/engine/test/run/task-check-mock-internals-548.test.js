// @ts-check
// #548 the simulated task check reports every open task its prompt lists (one entry per listed line, the generated
// entry's status), so a mock refactor run with all tasks done never loops back to task_check nor stops at
// task_check_incomplete.
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { applyMockTasks } = require('../../engine/mock-tasks');

const PROMPT = ['The tasks:', '- [ ] **Rule**: layers.js reads the globals', '- [ ] Split the scan', '- [x] Done before', '- [ ] Split the scan'].join('\n');
const generated = (status) => ({ tasks: [{ task: '(simulated) task', status, evidence: '(simulated) evidence', contradicts_pin: true }] });

test('#548 the mock task check reports each listed open task, repeated ones too, with the generated status', () => {
  const out = generated('not_done');
  applyMockTasks(out, PROMPT);
  // as many entries as `inputs.task | open_tasks | length`, refactor.yaml's count guard
  assert.deepEqual(out.tasks.map((t) => [t.task, t.status, t.contradicts_pin]), [
    ['**Rule**: layers.js reads the globals', 'not_done', true],
    ['Split the scan', 'not_done', true],
    ['Split the scan', 'not_done', true],
  ]);
});

test('#548 the mock task check keeps the generated entry without a task list, and leaves other answers alone', () => {
  const none = generated('done');
  applyMockTasks(none, 'No list here.');
  assert.deepEqual(none.tasks.map((t) => t.task), ['(simulated) task']);
  const other = { tasks: ['a string task'], summary: 'x' };
  applyMockTasks(other, PROMPT);
  assert.deepEqual(other, { tasks: ['a string task'], summary: 'x' });
  assert.doesNotThrow(() => applyMockTasks(null, PROMPT));
});
