// @ts-check
// An issue's dependency links written to its platform (#381): writeIssueLinks tries the native links first (GitHub's
// issue dependencies "blocked by", GitLab's issue links `is_blocked_by`, the adapters' issueBlockedByCommand) and,
// when the platform refuses them (an older server, a plan without blocking links), writes the fixed `## Depends on` /
// `## Blocks` sections into the issue's body (packages/shared/issue-links.js withIssueLinks), the form the backlog
// sync reads back either way. `repo` is a repository URL or an owner/name (github.com / gitlab.com).

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { withIssueLinks } = require('@craftorio/shared/issue-links');
const {
  adapterOf,
  cliTargetOrName,
  execCli,
  fetchIssue,
  parseRepoUrl,
  runCommand,
} = require('./issues');

// gh api / glab api: the path without the host, the host apart for a self-hosted server (epics.js apiTarget, an
// owner/name accepted too)
function apiTarget(p, repo) {
  const parsed = parseRepoUrl(repo) || { host: p.host, path: String(repo || '') };
  return { path: parsed.path, host: parsed.host, hostArgs: p.apiHostArgs(parsed) };
}

// `gh api ... --jq .id` answers the id; a JSON answer carries it in `id`
function parseId(out) {
  const text = String(out ?? '').trim();
  try {
    const v = JSON.parse(text);
    return typeof v === 'object' && v ? v.id : v;
  } catch {
    return text;
  }
}

// every "blocked by" pair of the links as [blocked, blocker]: its dependencies, and the issues it blocks
const pairs = (number, links) => [
  ...(links.dependsOn || []).map((d) => [number, d]),
  ...(links.blocks || []).map((b) => [b, number]),
];

// the blocker's reference: its id when the adapter has an id lookup (GitHub), else its number (GitLab's iid)
async function writeNative(p, repo, number, links, exec) {
  const api = apiTarget(p, repo);
  for (const [blocked, blocker] of pairs(number, links)) {
    const ref = p.issueIdCommand ? parseId(await runCommand(exec, p.issueIdCommand(api, blocker))) : blocker;
    await runCommand(exec, p.issueBlockedByCommand(api, blocked, ref));
  }
}

// the body with the sections, through the adapter's replace (gh reads a file, glab takes the text)
async function writeBody(p, platform, repo, number, text, exec) {
  const target = cliTargetOrName(platform, repo);
  // one file per process and issue, overwritten each time: gh reads it after the call starts
  const file = path.join(os.tmpdir(), `craftorio-issue-links-${process.pid}-${number}.md`);
  fs.writeFileSync(file, text);
  await runCommand(exec, p.issueSaveCommand({ target, n: String(number), mode: 'replace', file, text }));
}

/**
 * Writes an issue's dependency links: native when the platform takes them, else in the body. Without `body`, the
 * fallback reads the issue's current body first (a replace never drops its text).
 * @param {{ platform: string, repo: string, number: number, body?: string, links: { dependsOn?: number[], blocks?: number[] },
 *   exec?: (cli: string, args: string[]) => Promise<any> }} opts
 * @returns {Promise<{ method: 'native' | 'body', body: string }>}
 */
async function writeIssueLinks({ platform, repo, number, body, links, exec = execCli }) {
  const p = adapterOf(platform);
  if (!p) throw new Error(`Issue links need GitHub or GitLab (the backlog's platform is ${platform || 'not set'}).`);
  try {
    await writeNative(p, repo, number, links, exec);
    return { method: 'native', body: withIssueLinks(body ?? '', links) };
  } catch (e) {
    console.error(`issue links #${number}: native links refused, writing the body:`, e.message);
  }
  const current = body ?? ((await fetchIssue({ platform, repo, number, exec })).body || '');
  const text = withIssueLinks(current, links);
  await writeBody(p, platform, repo, number, text, exec);
  return { method: 'body', body: text };
}

module.exports = {
  writeIssueLinks,
};
