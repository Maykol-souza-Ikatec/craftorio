// @ts-check
// The then a run starts with (from packages/engine/engine/workflow.js, #443's file-size split): the given
// one; #631 feature.yaml's "Retrospective after" (the old develop-to-retrospective pipeline) chains the
// retrospective, which analyses this run when it ends, unless the run already has a then; else #702 a Code &
// Build run (its workflow declares `evidence`) whose issue names docs/work/<item>/plan.md chains sdlc-record
// (chain-model defaultThen), unless it was started with a then (Nothing included); #290 or whose issue an
// item of the project's documents repository (`docs`) lists in its front matter. A run with
// `retrospective: true` chains the retrospective, not sdlc-record (record it by hand then).
'use strict';

const chain = require('@craftorio/shared/chain-model');
const { findItemByIssue } = require('../work-item');

const thenWithRetrospective = (then, inputs) => (!then && [true, 'true'].includes(inputs.retrospective)
  ? chain.normalizeThen({ action: 'workflow', workflow: 'retrospective.yaml', map: { run_id: '@run' } })
  : then);
const itemOfIssues = (docs, issues) => (docs ? (issues || []).map((i) => findItemByIssue(docs.repo, i, docs.folder)).find(Boolean) || '' : '');
const sdlcRecordThen = (wf, given, inputs, issues, docs) => (wf.outputs?.evidence && given == null
  ? chain.normalizeThen(chain.defaultThen({ status: 'success', task: inputs.task, issues: issues || [], item: itemOfIssues(docs, issues) })) : null);

/** @param {{ then: any, inputs: any, wf: any, issues: any, docs: any }} run @param {any} given */
const startThen = (run, given) => thenWithRetrospective(run.then, run.inputs) || sdlcRecordThen(run.wf, given, run.inputs, run.issues, run.docs);

module.exports = { startThen };
