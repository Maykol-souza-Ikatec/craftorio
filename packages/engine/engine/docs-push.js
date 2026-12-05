// @ts-check
// #290 the push of a separate documents repository after sdlc-record's merge (`type: push_docs`,
// run/machine-steps.js runPushDocsStep), when the project's setting "Commit and push automatically"
// (Project Settings › Documents, docs.push, docs-location.js) is on. Never the product repository: the
// step only runs with a docs_repo, and the product's main keeps its own rule.
// - safeContentFindings(repoDir, files) → [{ file, line, rule }]: the content check before anything is
//   published (`files` repository-relative with `/`, `line` 1-based): 'home-folder' (a /home/<user>/ or
//   /Users/<user>/ path), 'windows-user' (<drive>:\Users\<user>\) and 'token' (the token shapes of
//   redact-baseline.js BASELINE, the one list; its `env-pair` left out: documents name variables like
//   `NPM_TOKEN=<yours>` in prose). [] for clean files; a file that cannot be read is skipped.
// - pushDocs(repoDir, { base, files, push }) → Promise<{ kind: 'push_docs', status, pushed, findings, reason,
//   message }>, never throws, never forces (`git push origin <base>`):
//   push false → 'waiting' (the commit waits for the owner's push); a content finding → 'blocked' (the
//   message names each file:line); a non-fast-forward → 'rejected'; any other error (no remote, no network,
//   no credentials) → 'failed'; else 'pushed'. The commit always stays in the local base.
'use strict';

const fs = require('fs');
const path = require('path');
const { BASELINE } = require('./redact-baseline');
const { git } = require('./worktree');

const PUSH_TIMEOUT_MS = 120e3;
const RULES = [
  { rule: 'home-folder', re: /(?:^|[^\w.-])\/(?:home|Users)\/[^/\s]+\//g },
  { rule: 'windows-user', re: /\b[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s]+[\\/]/gi },
  ...BASELINE.filter((b) => b.name !== 'env-pair').map((b) => ({ rule: 'token', re: b.re })),
];

function safeContentFindings(repoDir, files) {
  const findings = [];
  for (const file of Array.isArray(files) ? files : []) {
    let text;
    try { text = fs.readFileSync(path.join(repoDir, ...String(file).split('/')), 'utf8'); } catch { continue; }
    if (text.includes('\u0000')) continue; // an image: no text to check
    text.split('\n').forEach((l, i) => {
      const rules = new Set(RULES.filter(({ re }) => new RegExp(re.source, re.flags.replace('g', '')).test(l)).map((r) => r.rule));
      for (const rule of rules) findings.push({ file: String(file), line: i + 1, rule });
    });
  }
  return findings;
}

const firstLine = (s) => String(s || '').split('\n').map((l) => l.trim()).find(Boolean) || '';

/** @param {string} repoDir @param {{ base?: string, files?: string[], push?: boolean }} [opts] */
async function pushDocs(repoDir, { base = '', files = [], push = false } = {}) {
  const out = (status, message, extra = {}) => ({ kind: 'push_docs', status, pushed: status === 'pushed', findings: [], reason: status === 'pushed' ? '' : message, message, ...extra });
  try {
    if (!push) return out('waiting', `The documents commit is in the local ${base}, waiting for the owner's push (Project Settings › Documents › Commit and push automatically is off).`);
    const findings = safeContentFindings(repoDir, files);
    if (findings.length) {
      const where = findings.map((f) => `${f.file}:${f.line} (${f.rule})`).join(', ');
      return out('blocked', `Not pushed: the content check found what must not be published in ${where}. The commit stays in the local ${base}: fix it and push by hand.`, { findings });
    }
    try {
      await git(['push', 'origin', `refs/heads/${base}:refs/heads/${base}`], repoDir, { timeout: PUSH_TIMEOUT_MS, auth: true });
    } catch (e) {
      const said = String(e.message || e);
      const rejected = /non-fast-forward|\[rejected\]|fetch first|\brejected\b/i.test(said);
      const why = rejected
        ? `origin/${base} has commits the local ${base} lacks (non-fast-forward); never forced`
        : firstLine(said.replace(/^git push failed:\s*/, '')) || 'git push failed';
      return out(rejected ? 'rejected' : 'failed', `Not pushed: ${why}. The commit stays in the local ${base}.`, { reason: why });
    }
    return out('pushed', `Pushed the documents repository's ${base} to origin.`);
  } catch (e) {
    return out('failed', `Not pushed: ${firstLine(e.message)}. The commit stays in the local ${base}.`);
  }
}

module.exports = {
  pushDocs,
  safeContentFindings,
};
