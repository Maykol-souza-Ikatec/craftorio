// @ts-check
// The open tasks of an issue's Markdown task list (#548), for the Refactor workflow's task check:
// - openTasks(text): the text of each open `- [ ]` item (also `*` / `+` bullets), trimmed, in order;
//   checked `- [x]` items and plain bullets are left out; [] for a text without a task list (or no text).
// - tasksNotDone(reported): the task check's entries marked `not_done` ([] without a report).
// - tasksUnreported(reported, text): the open tasks the report does not mark done or out of scope (by
//   their trimmed text): what a run stopped after an incomplete check still owes.
// The template filters `open_tasks`, `tasks_not_done` and `tasks_unreported` (run/templates.js) give them
// to the workflows:
//   skip: { when: "not (inputs.task | open_tasks | length)", goto: review }

'use strict';

const OPEN_TASK = /^\s*[-*+]\s+\[ \]\s+(.*\S)\s*$/;

/**
 * @param {string | null | undefined} text
 * @returns {string[]}
 */
function openTasks(text) {
  return String(text ?? '').split(/\r?\n/).map((line) => OPEN_TASK.exec(line)?.[1]).filter((t) => typeof t === 'string');
}

/** @typedef {{ task?: string, status?: string, evidence?: string, contradicts_pin?: boolean }} ReportedTask */

/**
 * @param {ReportedTask[] | null | undefined} reported
 * @returns {ReportedTask[]}
 */
function tasksNotDone(reported) {
  return (Array.isArray(reported) ? reported : []).filter((t) => t && t.status === 'not_done');
}

/**
 * @param {ReportedTask[] | null | undefined} reported
 * @param {string | null | undefined} text
 * @returns {string[]}
 */
function tasksUnreported(reported, text) {
  const settled = new Set((Array.isArray(reported) ? reported : [])
    .filter((t) => t && (t.status === 'done' || t.status === 'out_of_scope'))
    .map((t) => String(t.task ?? '').trim()));
  return openTasks(text).filter((t) => !settled.has(t));
}

module.exports = {
  openTasks,
  tasksNotDone,
  tasksUnreported,
};
