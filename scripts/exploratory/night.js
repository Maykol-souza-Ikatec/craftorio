// The exploratory suite at night (#222, docs/agents/testing/exploratory.md): runs it without blocking and files an issue.
//   npm run test:e2e:exploratory:night [-- --repo owner/name] [--dry-run]
// runs `node scripts/e2e.js --exploratory` in simulation (CRAFTORIO_SIMULATION_ONLY=1), builds the table per battery
// code (report.js) and, when a scenario failed or the suite did not end green, files one issue titled
// `Exploratory suite red at night` with `gh issue create` (label bug), or comments on the open issue of that title so
// several red nights stay one issue. It always exits 0: a red night never blocks anything (the release step does).
// --dry-run writes the issue body and prints the gh command without calling gh. With no `gh` (or gh failing) the body
// stays in .test-output/e2e/exploratory-night.md and the reason is printed. Scheduled by the OS (cron on Linux, Task
// Scheduler on Windows): the engine has no scheduled command.

'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { DEFAULT_RESULTS, table, tally } = require('./report');

const ROOT = path.join(__dirname, '..', '..');
const OUT_DIR = path.dirname(DEFAULT_RESULTS);
const BODY_FILE = path.join(OUT_DIR, 'exploratory-night.md');
const TITLE = 'Exploratory suite red at night';

/** { repo, dryRun } of the command line. */
function parseArgs(argv) {
  const opts = { repo: null, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dry-run') opts.dryRun = true;
    else if (argv[i] === '--repo') opts.repo = argv[++i] || null;
  }
  return opts;
}

/** The codes with a failed scenario, in the table's order. */
function failedCodes(rows) {
  return Object.keys(rows).filter((code) => rows[code].failed > 0);
}

/** True when the night is red: the suite exited non-zero or a code has a failed scenario. */
function isRed(exitCode, rows) {
  return exitCode !== 0 || failedCodes(rows).length > 0;
}

/** The issue (or comment) body: the date, the failed codes, the table per code and how to reproduce. */
function issueBody({ rows, exitCode, date }) {
  const failed = failedCodes(rows);
  const lines = [
    `The exploratory E2E suite (\`npm run test:e2e:exploratory\`, simulation) was red on the night of ${date}.`,
    '',
    failed.length ? `Failed codes: ${failed.join(', ')}.` : `No code failed, but the suite exited with code ${exitCode} (it did not run or did not end).`,
    '',
  ];
  if (Object.keys(rows).length) lines.push(table(rows), '');
  lines.push(
    'Reproduce: `npm run test:e2e:exploratory`, then `node scripts/exploratory/report.js`.',
    'The codes are those of docs/agents/testing/exploratory.md. This run never blocks: the release step does.',
  );
  return lines.join('\n');
}

// gh's arguments, with --repo when one is given
const withRepo = (args, repo) => (repo ? [...args, '--repo', repo] : args);

/**
 * Files the night's issue or comments on the open one of the same title.
 * exec(cmd, args) returns { status, stdout, stderr } (spawnSync's shape). Returns { action, number?, error? }.
 */
function fileIssue({ bodyFile, repo, exec }) {
  const list = exec('gh', withRepo(['issue', 'list', '--state', 'open', '--search', `"${TITLE}" in:title`, '--json', 'number,title'], repo));
  if (list.error || list.status !== 0) return { action: 'none', error: String(list.error || list.stderr || 'gh issue list failed').trim() };
  let open = [];
  try { open = JSON.parse(list.stdout || '[]'); } catch { open = []; }
  const same = open.find((i) => i.title === TITLE);
  if (same) {
    const r = exec('gh', withRepo(['issue', 'comment', String(same.number), '--body-file', bodyFile], repo));
    return r.status === 0 ? { action: 'commented', number: same.number } : { action: 'none', error: String(r.stderr || 'gh issue comment failed').trim() };
  }
  const r = exec('gh', withRepo(['issue', 'create', '--title', TITLE, '--label', 'bug', '--body-file', bodyFile], repo));
  return r.status === 0 ? { action: 'created', url: String(r.stdout || '').trim() } : { action: 'none', error: String(r.stderr || 'gh issue create failed').trim() };
}

// no shell: gh is an executable (gh.exe on Windows), and a shell would join the arguments unquoted
const ghExec = (cmd, args) => spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8' });

function main(argv) {
  const opts = parseArgs(argv);
  // scripts/e2e.js --exploratory deletes an earlier results file first and prints the table per code
  const suite = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'e2e.js'), '--exploratory'], {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, CRAFTORIO_SIMULATION_ONLY: '1' },
  });
  const exitCode = suite.status == null ? 1 : suite.status;
  let rows = {};
  try { rows = tally(JSON.parse(fs.readFileSync(DEFAULT_RESULTS, 'utf8'))); } catch { rows = {}; }
  if (!isRed(exitCode, rows)) {
    console.log('exploratory night: green, no issue filed');
    return;
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(BODY_FILE, issueBody({ rows, exitCode, date: new Date().toISOString().slice(0, 10) }));
  if (opts.dryRun) {
    console.log(`exploratory night: red, dry run: gh issue create --title "${TITLE}" --body-file ${BODY_FILE}`);
    return;
  }
  const filed = fileIssue({ bodyFile: BODY_FILE, repo: opts.repo, exec: ghExec });
  if (filed.action === 'none') console.error(`exploratory night: red, no issue filed (${filed.error}); the body is in ${BODY_FILE}`);
  else console.log(`exploratory night: red, issue ${filed.action}${filed.number ? ` #${filed.number}` : ''}${filed.url ? ` ${filed.url}` : ''}`);
}

if (require.main === module) {
  try { main(process.argv.slice(2)); } catch (e) { console.error('exploratory night:', e.message); }
  process.exit(0);
}

module.exports = {
  failedCodes,
  fileIssue,
  isRed,
  issueBody,
  parseArgs,
  TITLE,
};
