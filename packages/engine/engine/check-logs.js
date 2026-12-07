// @ts-check
// Reading a failed CI check's log, shared by the Pull requests screen (domains/run/pull-detail.js, #229/#230) and the
// deterministic PR watcher's probe (engine/probes.js, #402). checkRunOf: a GitHub Actions check link → { run, job };
// logExcerpt: `gh run view --log-failed`'s text → its last LOG_LINES lines without the job, step and time prefixes;
// traceExcerpt: a GitLab job's trace → its last LOG_LINES readable lines (no ANSI escapes, no section markers);
// readJobLog / readCheckLog: one failed check's excerpt through a text runner (cli, args) → { exit_code, output },
// null when it cannot be read. Moved down from pull-detail.js (which re-exports them) so the engine area reads them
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

module.exports = {
  checkRunOf,
  LOG_LINES,
  logExcerpt,
  readCheckLog,
  readJobLog,
  traceExcerpt,
};
