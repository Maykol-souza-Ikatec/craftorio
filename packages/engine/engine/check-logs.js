// @ts-check
// Reading a failed CI check's log, shared by the Pull requests screen (domains/run/pull-detail.js, #229/#230) and the
// deterministic PR watcher's probe (engine/probes.js, #402). checkRunOf: a GitHub Actions check link → { run, job };
// logExcerpt: `gh run view --log-failed`'s text → its last LOG_LINES lines without the job, step and time prefixes;
// traceExcerpt: a GitLab job's trace → its last LOG_LINES readable lines (no ANSI escapes, no section markers);
// readJobLog / readCheckLog: one failed check's excerpt through a text runner (cli, args) → { exit_code, output },
// null when it cannot be read. RUNNER_FAILURES / runnerFailure(log): the one list of log lines that show a runner or
// infrastructure failure, not the code (#397 probes.js runner_failed, #402 pr-watcher.js classifyFailure), read in
// the job's output only (#442: not in the `run:` script GitHub echoes between `##[group]Run` and `##[endgroup]`). Moved down from pull-detail.js (which re-exports them) so the engine area reads them
// without requiring the domains area.

const github = require('@craftorio/shared/platforms/github');
const gitlab = require('@craftorio/shared/platforms/gitlab');
const { resolvePlatform } = require('@craftorio/shared/platforms');

const LOG_LINES = 40;

// #229: a check's link → its workflow run and job ({ run, job }), or null: the GitHub adapter's (#397: one copy)
const { checkRunOf } = github;

// #229: a `gh run view --log-failed` line whole: job, step and time before its text
const PREFIXED = /^[^\t]*\t[^\t]*\t\d{4}-\d\d-\d\dT/;

// #229: `gh run view --log-failed`'s text → its last LOG_LINES lines, without the job, step and time prefixes. The
// runner keeps only the output's end (machine-actions.js prCommand): a first line without its prefixes, under a
// prefixed one, was cut there and is left out
function logExcerpt(output) {
  const raw = String(output || '').replace(/\r/g, '').split('\n');
  if (raw.length > 1 && !PREFIXED.test(raw[0]) && PREFIXED.test(raw[1])) raw.shift();
  const lines = raw
    .map((l) => l.split('\t').slice(l.split('\t').length >= 3 ? 2 : 0).join('\t'))
    .map((l) => l.replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z ?/, ''));
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  return lines.length ? lines.slice(-LOG_LINES).join('\n') : null;
}

// #230: a GitLab job's trace → its last LOG_LINES lines, readable: no ANSI escapes, no section markers (the runner's
// `section_start:<time>:<name>\r`), the text after a carriage return (what a terminal shows)
function traceExcerpt(output) {
  const lines = String(output || '')
    .replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '')
    .split('\n')
    .map((l) => l.replace(/section_(?:start|end):\d+:[^\r\n]*\r/g, ''))
    .map((l) => l.split('\r').filter((part) => part.trim()).pop() || '');
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  while (lines.length && !lines[0].trim()) lines.shift();
  return lines.length ? lines.slice(-LOG_LINES).join('\n') : null;
}

// #230: a failed GitLab job's trace excerpt through the runner; null when unread
async function readJobLog(t, check, run) {
  const job = gitlab.jobIdOf(check.url);
  if (!job || !run) return null;
  const c = gitlab.jobTraceCommand(t, job);
  const r = await Promise.resolve().then(() => run(c.cli, c.args)).catch(() => null);
  return r && Number(r.exit_code) === 0 ? traceExcerpt(r.output) : null;
}

// #229: a failed check's log excerpt through the runner (cli, args) → { exit_code, output }; null when unread
// (#230: a GitLab job's trace on an MR)
async function readCheckLog(t, check, run) {
  if (t?.platform && resolvePlatform(t.platform).id === gitlab.id) return readJobLog(t, check, run);
  const ids = checkRunOf(check.url);
  if (!ids || !run) return null;
  const c = github.jobLogCommand(t, ids);
  const r = await Promise.resolve().then(() => run(c.cli, c.args)).catch(() => null);
  return r && Number(r.exit_code) === 0 ? logExcerpt(r.output) : null;
}

// #397/#402: what a failed job's log says when the runner or the infrastructure, not the code, failed it: a re-run may
// pass, no code change helps. The one copy (probes.js runnerFailure, pr-watcher.js classifyFailure). Extend it when a
// new case is seen, each one a line a code change cannot cause: a bare "Error response from daemon" is not one (a
// wrong image name or a missing registry login is the workflow's error).
const RUNNER_FAILURES = [
  /failed to set up container networking/i,
  /driver failed programming external connectivity/i,
  /failed to create endpoint/i,
  /network \S+ not found/i,
  /cannot connect to the docker daemon/i,
  /runner has received a shutdown signal/i,
  /lost communication with the server/i,
  /error response from daemon:.*(?:503|service unavailable|i\/o timeout|tls handshake timeout)/i,
  /\b(?:502 bad gateway|503 service unavailable|504 gateway time-?out)\b/i,
  /job failed \(system failure\)/i,
  /no space left on device/i,
];
// #442: a GitHub log line's text without `gh run view --log-failed`'s job, step and time prefixes (or a raw log's time)
const lineText = (l) => l.replace(/^[^\t]*\t[^\t]*\t(?=\d{4}-\d\d-\d\dT)/, '').replace(/^﻿?(?:\d{4}-\d\d-\d\dT[\d:.]+Z ?)?/, '');
// #442: GitHub echoes a step's `run:` script from `##[group]Run …` to the next `##[endgroup]`: what the job was told
// to do (a retry loop's `echo "…no space left on device…"`), not what it printed
const SCRIPT_START = /^##\[group\]Run\b/;
const GROUP_END = /^##\[endgroup\]/;
// a log → its first output line matching RUNNER_FAILURES (trimmed), or null; the echoed scripts are skipped (#442)
function runnerFailure(log) {
  let script = false;
  for (const l of String(log || '').split(/\r?\n/)) {
    const text = lineText(l);
    if (script) script = !GROUP_END.test(text);
    else if (SCRIPT_START.test(text)) script = true;
    else if (RUNNER_FAILURES.some((re) => re.test(l))) return l.trim().slice(0, 300);
  }
  return null;
}

module.exports = {
  checkRunOf,
  LOG_LINES,
  logExcerpt,
  readCheckLog,
  readJobLog,
  RUNNER_FAILURES,
  runnerFailure,
  traceExcerpt,
};
