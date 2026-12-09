// @ts-check
// #432: the slop check of an agent step's human-facing output, run once per turn (workflow.js runAgentStep).
// A step lists the output fields a person reads in `human_text` (e.g. `issues[].body`, `text` for a text answer);
// slopRewriter(run, turn) returns rewrite(output): when those fields carry AI slop (domains/writing/slop-check.js)
// the hits go back to the writer once in a follow-up turn (true: a rewrite came back through turn.answer); what a
// rewrite still has is logged (`slop_left`), never sent back again, and a pausing run gets no extra turn.
// Topic doc: docs/agents/engine/human-text.md.

'use strict';

const {
  humanTextHits,
  rewritePrompt,
} = require('../../domains/writing/slop-check');

/**
 * @param {any} run the WorkflowRun (sendToAgent, followUpPrompt, emitEvent, agentsLanguageCode, pausing)
 * @param {{ step: any, agentName: string, prompt: string, opts: object, last: () => { text: string }, answer: (res: any) => void }} turn
 * @returns {((output: any) => Promise<boolean>) & { text: () => Promise<void> }}
 */
function slopRewriter(run, { step, agentName, prompt, opts, last, answer }) {
  let sent = false;
  const rewrite = async (/** @type {any} */ output) => {
    const found = step.human_text ? humanTextHits(output, step.human_text, { language: run.agentsLanguageCode() }) : [];
    if (!found.length) return false;
    const where = [...new Set(found.map((f) => f.field))].join(', ');
    const count = found.reduce((n, f) => n + f.hits.length, 0);
    if (sent || run.pausing) {
      run.emitEvent('log', { level: 'warn', kind: 'slop_left', step_id: step.id, message: `${step.id}: ${count} AI slop pattern(s) left in ${where} after the rewrite.` });
      return false;
    }
    sent = true;
    run.emitEvent('log', { level: 'info', kind: 'slop_found', step_id: step.id, message: `${step.id}: ${count} AI slop pattern(s) in ${where}; ${agentName} rewrites them once.` });
    answer(await run.sendToAgent(agentName, run.followUpPrompt(agentName, prompt, last().text, rewritePrompt(found)), { ...opts, retry: true }));
    return true;
  };
  // a step without a schema: its whole answer is the text; a rewrite is checked again (that check only logs)
  const text = async () => {
    if (await rewrite({ text: last().text })) await rewrite({ text: last().text });
  };
  return Object.assign(rewrite, { text });
}

module.exports = {
  slopRewriter,
};
