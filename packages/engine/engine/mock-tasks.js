// @ts-check
// The simulated task check's report (#548, refactor.yaml's `task_check`): applyMockTasks(out, prompt) turns
// the generated `tasks` (one entry, its status and contradicts_pin from mockSequences) into one entry per open
// `- [ ]` task the prompt lists (in order, duplicates kept, matching the count guard), so a simulated check reports every task and a run with
// all tasks done goes straight to the review. A prompt without a task list keeps the generated entry.
// providers.js's mockAnswer calls it after mockValue, as it does applyMockPlan.

'use strict';

const { openTasks } = require('./task-list');

/**
 * @param {any} out
 * @param {string | null | undefined} prompt
 */
function applyMockTasks(out, prompt) {
  const first = out && Array.isArray(out.tasks) && out.tasks[0];
  if (!first || typeof first !== 'object' || !('task' in first)) return;
  const listed = openTasks(prompt);
  if (listed.length) out.tasks = listed.map((task) => ({ ...first, task }));
}

module.exports = {
  applyMockTasks,
};
