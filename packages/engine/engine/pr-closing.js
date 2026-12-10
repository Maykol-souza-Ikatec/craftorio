// @ts-check
// #467: the PR/MR a run opens closes the run's issues because the engine says so, not because the agent was asked
// to: once the step that opens or updates it (pr-pipeline's ci and pr_open, `wip_guard`) answers with its pr_url,
// its description gets one `Closes #<n>` line per issue it does not close yet. The CLIs come from the platform
// adapters (requestBodyCommand / parseRequestBody / requestBodySaveCommand, packages/shared/platforms/).
//   withPrClosingLines(body, issues)  → { body, added }: the lines go before the Craftorio footer's `---` (#427), else
//       at the end; `added` [] when every issue is closed already (closing-trailer.js closingIssues: close, fix and
//       resolve only; "Implements #n" closes nothing on GitHub and nothing closes the issue after the merge)
//   ensurePrCloses({ url, issues, dir, exec })  → { added, skipped? }: reads the description, saves it again only when
//       a line is missing (idempotent). exec(cli, args) → stdout, rejects on a failure (backlog's execCli).

'use strict';

const fs = require('fs');
const path = require('path');
const { resolvePlatform } = require('@craftorio/shared/platforms');
const { closingIssues, issueList } = require('./closing-trailer');
const { parseTarget } = require('./probes');

/** @param {string} body @param {number[]} issues @returns {{ body: string, added: number[] }} */
function withPrClosingLines(body, issues) {
  const text = String(body || '').replace(/\r\n/g, '\n');
  const closed = new Set(closingIssues(text));
  const added = issueList(issues).filter((n) => !closed.has(n));
  if (!added.length) return { body: text, added };
  const lines = added.map((n) => `Closes #${n}`).join('\n');
  const footer = [...text.matchAll(/^---[ \t]*$/gm)].pop();
  if (!footer || footer.index === undefined) return { body: `${text.trimEnd()}${text.trim() ? '\n\n' : ''}${lines}\n`, added };
  const before = text.slice(0, footer.index).trimEnd();
  return { body: `${before}${before ? '\n\n' : ''}${lines}\n\n${text.slice(footer.index)}`, added };
}

/**
 * @param {{ url: string, issues: number[], dir: string, exec: (cli: string, args: string[]) => Promise<any> }} o
 * @returns {Promise<{ added: number[], skipped?: string }>}
 */
async function ensurePrCloses({ url, issues, dir, exec }) {
  const t = parseTarget(url);
  if (!t || t.kind !== 'pr') return { added: [], skipped: `${url || '(none)'} is not a pull/merge request URL` };
  const p = resolvePlatform(t.platform);
  const read = p.requestBodyCommand(t);
  const next = withPrClosingLines(p.parseRequestBody(String(await exec(read.cli, read.args) || '')), issues);
  if (!next.added.length) return { added: [] };
  const file = path.join(dir, `pr-${t.id}-body.md`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, next.body);
  const save = p.requestBodySaveCommand(t, { file, text: next.body });
  await exec(save.cli, save.args);
  return { added: next.added };
}

module.exports = {
  ensurePrCloses,
  withPrClosingLines,
};
