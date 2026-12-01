// @ts-check
// Flaky under load (#146), for runSuite (packages/engine/engine/suite-step.js) after a red round that
// did not time out (a timed-out one is #396's rerunAlone): each file that failed reruns alone once on
// the branch (at most FLAKY_RERUN_MAX files: more is a broken change, not load). An E2E round with
// `--grep` reruns the failed scenarios' own tags (anchored like #93: `@issue-<n>(?![0-9])`, else the
// scenario's first @tag); a scenario without a tag, or a command that cannot take files, is not rerun.
// A file that passes alone leaves out.failures for out.flaky ({ file, failures: the round's, alone:
// runFileAlone's result }), named in the step's message and suiteMessage (the gate, the Supervisor);
// nothing is quarantined. One that fails or hangs alone too stays a failure, as before.

'use strict';

const FLAKY_RERUN_MAX = 10;
const GREP = /--grep(=|\s+)("[^"]*"|'[^']*'|\S+)/;
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// The scenario's tag to grep, anchored; null without one
function scenarioTag(name) {
  const issue = String(name || '').match(/@issue-\d+/);
  if (issue) return `${issue[0]}(?![0-9])`;
  const tag = String(name || '').match(/@[\w-]+/);
  return tag ? `${tag[0]}(?![\\w-])` : null;
}

// The command that reruns one failed file alone, or null when it cannot: a `--grep` round greps the
// failures' tags (null when one has none); any other command: filtered() (suite-step's filteredCommand).
function aloneCommand(command, failures, filtered) {
  if (!GREP.test(command)) return filtered();
  const tags = failures.map((f) => scenarioTag(f.test));
  if (!tags.length || tags.includes(null)) return null;
  return command.replace(GREP, () => `--grep "${[...new Set(tags)].join('|')}"`);
}

// out: runSuite's output (failures, flaky); commandFor(file, failures) → the command or null;
// runAlone(file, cmd, n) → runFileAlone's { status, ms, log, … } (n: the rerun's number, for its log).
/** @param {any} out @param {{ signal?: AbortSignal | null, log?: (level: string, text: string) => void, commandFor: Function, runAlone: Function }} opts */
async function rerunFailedAlone(out, { signal, log = () => {}, commandFor, runAlone }) {
  const byFile = new Map();
  for (const f of out.failures) {
    if (!f.file || f.test === '(unrecognized failure)') continue;
    if (!byFile.has(f.file)) byFile.set(f.file, []);
    byFile.get(f.file).push(f);
  }
  const files = [...byFile.keys()];
  if (files.length > FLAKY_RERUN_MAX) log('info', `suite: ${count(files.length, 'file')} failed: only the first ${FLAKY_RERUN_MAX} rerun alone`);
  let n = 0;
  for (const file of files.slice(0, FLAKY_RERUN_MAX)) {
    if (signal?.aborted) break;
    const failures = byFile.get(file);
    const cmd = commandFor(file, failures);
    if (!cmd) continue;
    n += 1;
    log('info', `suite: ${file} failed in the whole round: rerunning it alone once`);
    const alone = await runAlone(file, cmd, n);
    if (alone.status !== 'pass') continue;
    log('info', `suite: ${file} passes alone: flaky under load, not counted`);
    out.failures = out.failures.filter((f) => !failures.includes(f));
    out.flaky.push({ file, failures, alone });
  }
}

// The step message's note: '' without flaky files
const flakyNote = (flaky) => (flaky?.length ? ` (${count(flaky.length, 'file')} flaky under load not counted: failed in the round, passed alone)` : '');

// suiteMessage's block: [] without flaky files
function flakyLines(flaky) {
  if (!flaky?.length) return [];
  return ['Flaky under load (failed in the whole round, passed alone; not counted, not quarantined):',
    ...flaky.map((f) => `- ${f.file}: ${f.failures?.[0]?.test || 'failed'} in the round, passed alone in ${(Number(f.alone?.ms || 0) / 1e3).toFixed(1)} s${f.alone?.log ? ` (log ${f.alone.log})` : ''}`)];
}

module.exports = {
  aloneCommand,
  FLAKY_RERUN_MAX,
  flakyLines,
  flakyNote,
  rerunFailedAlone,
  scenarioTag,
};
