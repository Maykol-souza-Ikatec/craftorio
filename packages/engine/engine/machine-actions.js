// The run's machine actions as an injected adapter (#353): what a run does on the machine besides
// its agent turns (git, `merge: local`, the local base's push (#861), `ship:`, the PR/MR and CI probes, transition actions, the
// suite's and the test requests' commands, screenshots, the release version, the security tools run again (#159), the provider an agent
// turn starts). `real()` does it; `simulated({ sequences })` does what a mock run did before (#353:
// the `this.mock` branches of packages/engine/engine/run/): nothing runs, merges, pushes or captures, probes
// follow MOCK_PROBES (or mockSequences.probes), `action_errors` fails the first transitions of a step,
// and every agent gets the mock provider. Each adapter says what it is in `simulated`.
// WorkflowRun takes one as its `machine` option (the one matching `mock` when none is given) and
// refuses a mismatch: a real run never takes the simulated adapter, nor the reverse. The safety rule
// (CRAFTORIO_SIMULATION_ONLY refuses real providers, packages/engine/engine/providers.js) is not here: a real
// adapter under simulation-only is still refused where it was.

'use strict';

const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');
const {
  cleanHistory,
  git,
  mergeLocally,
  resolveBaseRef,
  wipCommits,
} = require('./worktree');
const { childEnv, PLATFORM_CLIS } = require('./child-env');
const {
  rerunCommands,
  runCli,
  runProbe,
  runText,
} = require('./probes');
const { runsOnPullRequests } = require('./ci-triggers');
const { captureScreenshots } = require('./screenshot-step');
const { capturePreview } = require('./preview-capture');
const suiteStep = require('./suite-step');
const {
  affectedTests,
  changedFiles,
  guardFiles,
  isTest,
  relatedTests,
} = require('./affected-tests');
const {
  affectedCargoCommand,
  affectedCrates,
  cargoMetadata,
} = require('./cargo-affected');
const {
  closeLeftOpen,
  pushBase,
  shipRelease,
  writeProductVersion,
  writeReleaseNotes,
  writeReleaseVersion,
} = require('../domains/releases/releases');
const { rewindToOrigin } = require('./base-update'); // #370
const { ensurePrCloses } = require('./pr-closing'); // #467
const {
  confirmedFailures,
  readStore,
  recordSightings,
} = require('./base-health-store');
const { pushDocs } = require('./docs-push');
const dependencyGuard = require('../domains/security/dependency-guard');
const securityRun = require('../domains/security/security-run');
const securityTools = require('../domains/security/security-tools');
const { e2eDependencyChanges } = require('./simulation');

// Simulation: probe states per call, per probe (mockSequences.probes: { step: [...] } overrides them).
// The CI check fails once (the agent triages it), then passes without an agent turn.
const MOCK_PROBES = {
  pr_checks: ['pending', 'failed', 'pending', 'passed'],
  pr_changes: ['unchanged', 'changed'],
  workflow_run: ['pending', 'passed'],
  // the check right before a merge (`check:` / `precheck:`): mergeable; a conflict is simulated with
  // mockSequences.probes: { '<step>:check': [...], '<step>:precheck': [...] }
  pr_mergeable: ['passed'],
  // #809 the PR monitor: CI still running, then ready to merge, then merged by the (simulated) team
  pr_monitor: ['pending', 'ready', 'merged'],
};
// #809: the card of a simulated PR monitor read (run-pr.js fetchPrMonitor's shape)
function simulatedMonitor(state) {
  const running = state === 'pending';
  return {
    ci: { status: running ? 'running' : 'passed', failed: [] },
    review: { status: running ? 'required' : 'approved', by: running ? [] : ['reviewer'] },
    conflicts: { status: 'none' },
    comments: { unanswered: 0 },
    result: { ready: state === 'ready', blockers: running ? ['CI running', 'approvals missing'] : [] },
  };
}

// #159: each tool's answer, one after the other; a tool that fails or is missing says so and the others still run
async function rerunTools(toolIds, runOne) {
  const out = {};
  for (const toolId of toolIds) {
    try {
      out[toolId] = { raws: (await runOne(toolId)).raws };
    } catch (e) {
      out[toolId] = { error: String(e?.message || e).slice(0, 500), not_installed: e?.code === 'not_installed' };
    }
  }
  return out;
}

// #166: a project snapshot { manifest, lock } of the checkout `dir` (read: the file's text, or null)
function snapshotOf(read) {
  const parse = (text) => { try { return text ? JSON.parse(text) : null; } catch { return null; } };
  return { manifest: parse(read('package.json')) || {}, lock: parse(read('package-lock.json')) };
}

// #166: the registry the project's .npmrc names (`registry=`), or undefined (npm's public one)
function projectRegistry(dir) {
  try {
    const m = /^\s*registry\s*=\s*(\S+)\s*$/m.exec(fs.readFileSync(path.join(dir, '.npmrc'), 'utf8'));
    return m ? m[1] : undefined;
  } catch { return undefined; }
}

// #166: every registry URL the project's .npmrc names (`registry=` and the scoped `@scope:registry=`, e.g.
// GitHub Packages): the hosts the dependency check takes as "from the registry"
function projectRegistries(dir) {
  try {
    const text = fs.readFileSync(path.join(dir, '.npmrc'), 'utf8');
    return [...text.matchAll(/^\s*(?:@[^:\s]+:)?registry\s*=\s*(\S+)\s*$/gm)].map((m) => m[1]);
  } catch { return []; }
}

// #166 `type: dependency_check`: the checkout's package.json/package-lock.json against the merge-base's (like
// the secret scan: a base that moved on does not show its own changes as the branch's), and the lookups of the
// real boundaries (OSV-Scanner, `npm audit signatures`, the project's registry); null without a package.json.
// #395: a branch base resolves as the run's worktree started from it (worktree.js resolveBaseRef, `remote`: the
// run's worktree.remote): origin/<base> first for a remote run, the local <base> first for a local one; any other
// revision (HEAD, a commit) as it is. A base found nowhere gives { missingBase, head } and no comparison: an
// empty base snapshot would list the whole lockfile as added.
async function realDependencyInputs({ dir, base, signal, remote = true }) {
  const file = (name) => path.join(dir, name);
  if (!fs.existsSync(file('package.json'))) return null;
  const head = snapshotOf((name) => (fs.existsSync(file(name)) ? fs.readFileSync(file(name), 'utf8') : null));
  const ref = (base !== 'HEAD' && await resolveBaseRef(dir, base, { remote }))
    || (!String(base).startsWith('-') && await git(['rev-parse', '--verify', '--quiet', `${base}^{commit}`], dir).then(() => base, () => null));
  if (!ref) return { missingBase: base, head };
  const from = (await git(['merge-base', ref, 'HEAD'], dir).catch(() => '')) || ref;
  const baseText = {};
  for (const name of ['package.json', 'package-lock.json']) baseText[name] = await git(['show', `${from}:${name}`], dir).catch(() => null);
  const facts = new Map();
  const registryUrl = projectRegistry(dir);
  const registry = (name, version) => {
    const key = `${name}@${version}`;
    if (!facts.has(key)) facts.set(key, securityRun.npmRegistryFacts(name, version, { registry: registryUrl, signal }));
    return facts.get(key);
  };
  const project = { folder: dir };
  return {
    base: snapshotOf((name) => baseText[name]),
    head,
    registries: projectRegistries(dir),
    lookups: {
      osv: async (pkgs) => {
        const names = new Set(pkgs.map((p) => `${p.name}@${p.version}`));
        const { raws } = await securityRun.runTool('osv-scanner', { project, detected: securityTools.detect(project), signal });
        return raws.filter((r) => names.has(`${r.package}@${r.version}`)).map((r) => ({ name: r.package, version: r.version, ids: r.ids }));
      },
      signatures: async (pkgs) => {
        const { invalid } = await securityRun.npmAuditSignatures({ folder: dir, signal });
        const bad = new Set(invalid.map((e) => `${e.name}@${e.version}`));
        // an alias (`lodash@npm:other`): failed under its real name or the name it is installed under
        return pkgs.map((p) => ({ name: p.name, version: p.version, ok: !bad.has(`${p.name}@${p.version}`) && !(p.alias && bad.has(`${p.alias}@${p.version}`)) }));
      },
      registry,
      installScript: async (name, version) => (await registry(name, version)).installScript,
    },
  };
}

// The affected tests of a simulated change (scope: affected, run-tests `affected`)
const SIMULATED_FILES = ['test/simulated.test.js', 'test/simulated-other.test.js'];

// #470 (SEC-5): the allowlisted environment; the platform tokens pass (the workflow's own
// `gh pr merge` / `glab mr merge`), plus the workflow's env.passthrough
const runCommand = (cmd, { cwd, passthrough = [] } = {}) => new Promise((resolve) => {
  exec(cmd, { cwd, windowsHide: true, env: childEnv(process.env, { platforms: PLATFORM_CLIS, passthrough }) }, (err, stdout, stderr) => {
    resolve({ skipped: false, exit_code: err ? err.code ?? 1 : 0, output: `${stdout}${stderr}`.slice(-4000), stdout, stderr });
  });
});

function real() {
  return {
    simulated: false,
    git: (args, cwd) => git(args, cwd),
    // fast-forwards the local base to the run's branch (packages/engine/engine/worktree.js mergeLocally) →
    // its result with base_commit (#289), the base's tip before the merge; #467 issues: the run's, closed by its last commit
    async mergeLocal({ repo, dir, base, log, keepMerges = false, refuseWip = true, issues = [] }) {
      if (!dir) throw new Error('merge: local needs the run\'s git worktree (orchestrator.worktree on a git repository).');
      const baseCommit = await git(['rev-parse', `refs/heads/${base}`], repo).then((s) => s.trim(), () => null);
      return { ...(await mergeLocally({ repo, dir, base, log, keepMerges, refuseWip, issues })), base_commit: baseCommit };
    },
    // #425: squashes the run's branch into the merge agent's clean commits (worktree.js cleanHistory, same tree)
    cleanHistory: ({ dir, base, commits, own, log }) => cleanHistory({ dir, base, commits, own, log }),
    // #425: the run's work-in-progress commits (worktree.js wipCommits), before a PR/MR step pushes
    wipCommits: ({ dir, base, own }) => wipCommits({ dir, base, own }),
    ship: ({ repo, base, tag, expect }) => shipRelease({ repo, base, tag, expect }),
    // #861: a Local run's push_main pushes the local base (a local-folder origin: fast-forwarded there)
    pushBase: ({ repo, base }) => pushBase({ repo, base }),
    // #467: after that push, the run's issues still open closed with a comment naming the commit (the platform's own
    // close given 10 s first)
    closeLeftOpen: (o) => closeLeftOpen({ ...o, settleMs: 10e3 }),
    // #370: the push was rejected because origin moved: the local base goes back on origin/<base> (base-update.js)
    rewindBase: ({ repo, base, branch }) => rewindToOrigin({ repo, base, branch }),
    // #290: sdlc-record's push_docs pushes a separate documents repository's base (docs-push.js, never forced);
    // #358 `update`: in Remote mode the product's local base, first updated on origin/<base>
    pushDocs: ({ repo, base, files, push, update }) => pushDocs(repo, { base, files, push, update }),
    // what a ship needs before it does anything (WorkflowRun.shipGuard): checked
    guardShip: (check) => check(),
    // a transition's action / merge / ship: no simulated failure
    transitionFault: () => {},
    runAction: runCommand,
    probe: (args) => runProbe(args),
    // #184: whether the worktree's CI runs on the branch's PR/MR (its triggers)
    ciRunsOnPrs: (dir, { branch }) => runsOnPullRequests(dir, { branch }),
    // #810: a merge or close from the app (an adapter's requestMergeCommand / requestCloseCommand { cli, args },
    // no shell) → { exit_code, output }; the platform tokens pass, as for runAction (probes.js runText)
    prCommand: ({ cli, args }) => runText(cli, args, { timeout: 120000, keep: 4000 }).then((r) => ({ skipped: false, ...r })),
    // #467: the run's PR/MR description gets a `Closes #<n>` line per issue it does not close (pr-closing.js)
    ensurePrCloses: ({ url, issues, dir }) => ensurePrCloses({ url, issues, dir, exec: (cli, args) => runCli(cli, args) }),
    // #402: the PR watcher re-runs an infrastructure failure's jobs once (probes.js rerunCommands) → { ok } or { error }
    async rerunJobs({ target, jobs = [] }) {
      const cmds = rerunCommands(target, jobs);
      if (!cmds.length) return { error: 'no GitHub Actions run or GitLab CI job to re-run' };
      for (const c of cmds) {
        const r = await this.prCommand(c);
        if (r.exit_code) return { error: `${c.cli} ${c.args.slice(0, 2).join(' ')}: ${r.output}`.slice(0, 500) };
      }
      return { ok: true };
    },
    runSuite: (opts) => suiteStep.runSuite({ ...opts, mock: false }),
    redCheck: (output, files, { mockResult } = {}) => suiteStep.redCheck(output, files, { mock: false, mockResult }),
    relatedTests: (opts) => relatedTests(opts),
    // the listed test files that exist in the checkout
    existingFiles: (cwd, files) => files.filter((f) => cwd && fs.existsSync(path.join(cwd, f))),
    // #211, #405: the run's pre-existing failures go to the project's base-health store (record only:
    // the service files the issue, packages/engine/service/areas/base-health.js)
    noteFailingOnMain: (root, info) => recordSightings(root, info).catch(() => { /* reported in the run anyway */ }),
    // #527: the failures a base check confirmed red alone since its last green check, the only ones a
    // run's suite counts as pre-existing (a store it cannot read: none confirmed)
    confirmedOnMain: (root, projectId) => { try { return confirmedFailures(root, projectId); } catch { return []; } },
    // #736: the base's last green commit (the base health's lastGreen), null when unknown
    lastGreenOnMain: (root, projectId) => { try { return readStore(root, projectId).lastGreen?.commit || null; } catch { return null; } },
    // the test files the run's change can break (#212), plus those that failed in an earlier round;
    // only the failures the unit runner runs (#754 #755: never a .feature an E2E step failed);
    // #736: plus the repository-wide guards (test/guards.json), in every affected selection;
    // #444 remote: the run's worktree.remote, how a branch base resolves (origin/<base> first)
    // #175 scope: 'module', the module selection (a file list, as an affected one)
    affectedTests({ root, base, failed = [], remote = true, scope = 'affected' }) {
      if (!root || !base) return { mode: 'all', files: [], reasons: {}, changed: [], slow: [], why: 'the run has no worktree or base branch: the whole suite' };
      const sel = affectedTests({ root, base, remote, scope });
      const listed = sel.mode !== 'all';
      for (const f of failed) {
        if (!listed || !isTest(f) || sel.files.includes(f) || !fs.existsSync(path.join(root, f))) continue;
        sel.files.push(f);
        sel.reasons[f] = 'failed in an earlier round';
      }
      for (const f of listed ? guardFiles(root) : []) {
        if (sel.files.includes(f)) continue;
        sel.files.push(f);
        sel.reasons[f] = 'repository-wide guard (test/guards.json)';
      }
      sel.files.sort();
      return sel;
    },
    // #200: a Cargo workspace's `cargo test` narrowed to the crates the change touches and their
    // dependents (cargo-affected.js): { command, crates }, null when there is nothing to narrow
    async affectedCrates({ root, base, command, env, remote = true }) {
      if (!root || !base || !fs.existsSync(path.join(root, 'Cargo.toml'))) return null;
      const cmd = command || suiteStep.detectTestCommand(root) || '';
      if (!affectedCargoCommand(cmd, ['_'])) return null;
      let changed;
      try { changed = changedFiles(root, base, { remote }); } catch { return null; }
      const metadata = await cargoMetadata(root, { env });
      const crates = metadata ? affectedCrates({ metadata, changedFiles: changed }) : null;
      // every member affected (a change in the base crate): the whole run decides, no round twice as long
      if (crates && crates.length >= (metadata.workspace_members || metadata.packages || []).length) return null;
      const narrowed = affectedCargoCommand(cmd, crates);
      return narrowed ? { command: narrowed, crates } : null;
    },
    // #649: a project without a screenshot command is captured through its local preview (Run App)
    captureScreenshots: (opts) => captureScreenshots({ capturePreview, ...opts, mock: false }),
    // #46: the product's own version command runs as a transition's action does
    writeProductVersion: ({ passthrough = [], ...opts }) => writeProductVersion({ ...opts, mock: false, run: (cmd, o) => runCommand(cmd, { ...o, passthrough }) }),
    writeReleaseVersion: (opts) => writeReleaseVersion({ ...opts, mock: false }),
    writeReleaseNotes: (opts) => writeReleaseNotes({ ...opts, mock: false }),
    provider: (agent, providers) => providers?.[agent.provider],
    // #159 `type: security_rerun`: the security tools run again on the checkout → { <tool id>: { raws } | { error, not_installed? } };
    // gitleaks reads the checkout's files as they are now (`target`: the finding's file), not the history
    securityRerun: ({ tools, folder, repo, target = '', signal }) => rerunTools(tools, (toolId) => {
      const project = { folder, repo };
      return securityRun.runTool(toolId, { project, detected: securityTools.detect(project), signal, checkout: { target } });
    }),
    // #166 `type: dependency_check`: { base, head, lookups } of the checkout against `base`, or null (no package.json);
    // #395 { missingBase, head } when `base` exists neither locally nor on origin
    dependencyCheckInputs: (opts) => realDependencyInputs(opts),
    // #414: the run's temp folder (<run>/tmp), created → its path
    runTmp(runDir) {
      const tmp = path.join(runDir, 'tmp');
      fs.mkdirSync(tmp, { recursive: true });
      return tmp;
    },
  };
}

// sequences: the run's mockSequences ({ probes: { step: [...] }, action_errors: { step: n } }).
function simulated({ sequences = null } = {}) {
  const probeCalls = {}; // step -> probes answered
  const transitionCalls = {}; // step -> transition actions/merges run (sequences.action_errors)
  let acted = null; // #810: the simulated PR merged or closed from the app
  return {
    simulated: true,
    // no git runs: an empty answer, whatever the folder
    git: () => Promise.resolve(''),
    mergeLocal: () => Promise.resolve({ skipped: true, output: '[mock] local merge not executed' }),
    cleanHistory: () => Promise.resolve({ status: 'skipped', skipped: true, reason: '[mock] history not rewritten' }),
    wipCommits: () => Promise.resolve([]),
    ship: () => Promise.resolve({ skipped: true, output: '[mock] release not pushed, not tagged' }),
    pushBase: () => Promise.resolve({ skipped: true, pushed: false, commits: [], output: '[mock] local base not pushed' }),
    closeLeftOpen: () => Promise.resolve({ closed: [], already: [], failed: [], skipped: '[mock] no issue closed' }),
    rewindBase: () => Promise.resolve({ ok: false, reason: '[mock] local base not moved' }),
    pushDocs: ({ base }) => Promise.resolve({ kind: 'push_docs', status: 'waiting', pushed: false, findings: [], reason: '[mock] documents not pushed', message: `[mock] the documents' ${base} not pushed` }),
    // a simulated gate is never the owner's own answer, and nothing ships: no guard
    guardShip: () => {},
    // sequences.action_errors: { step: n } fails the first n actions/merges/ships of that step
    transitionFault({ stepId, action, merge }) {
      const n = (transitionCalls[stepId] = (transitionCalls[stepId] || 0) + 1);
      if (n <= (sequences?.action_errors?.[stepId] || 0)) {
        throw new Error(`(simulated) ${merge ? 'local merge: the branch conflicts with the local base in src/simulated.js' : `action failed: ${action}`}`);
      }
    },
    runAction: () => Promise.resolve({ skipped: true, output: '[mock] action not executed' }),
    // #810: nothing reaches the platform; the simulated PR monitor then reads the PR merged or closed
    // (#397: only after a PR command; a CI re-run, `gh run rerun`, changes nothing). #422: a native auto-merge
    // request (--auto / --auto-merge) or its cancel (--disable-auto, the GitLab api call) changes nothing either
    prCommand({ args }) {
      const later = (args || []).some((a) => ['--auto', '--auto-merge', '--disable-auto'].includes(a)) || args?.[0] === 'api';
      if (['pr', 'mr'].includes(args?.[0]) && !later) acted = args?.[1] === 'close' ? 'closed' : 'merged';
      return Promise.resolve({ skipped: true, exit_code: 0, output: `[mock] ${(args || []).slice(0, 2).join(' ')} not executed` });
    },
    probe({ probe, stepId, baseline }) {
      if (baseline) return Promise.resolve({});
      if (probe === 'pr_monitor' && acted) return Promise.resolve({ state: acted, detail: `(simulated) ${probe}: ${acted} from the app` });
      const seq = sequences?.probes?.[stepId] || MOCK_PROBES[probe];
      const n = (probeCalls[stepId] = (probeCalls[stepId] || 0) + 1);
      const state = seq[Math.min(n - 1, seq.length - 1)];
      // #402: an object item is the probe's whole result ({ state, detail, snapshot }: a seeded PR watcher snapshot)
      if (state && typeof state === 'object') return Promise.resolve(JSON.parse(JSON.stringify(state)));
      return Promise.resolve({ state, detail: `(simulated) ${probe}: ${state}`, ...(probe === 'pr_monitor' ? simulatedMonitor(state) : {}) });
    },
    // #402: nothing reaches the platform (never prCommand here: it reads the PR merged)
    rerunJobs: () => Promise.resolve({ skipped: true, output: '[mock] failed jobs not re-run' }),
    ensurePrCloses: () => Promise.resolve({ added: [], skipped: '[mock] PR description not read' }),
    // #184: the probes are scripted (mockSequences.probes): a PR always gets checks, the grace stays
    ciRunsOnPrs: () => true,
    // nothing runs: the log says so and the result is `mockResult` (mockSequences.suite)
    runSuite: (opts) => suiteStep.runSuite({ ...opts, mock: true }),
    redCheck: (output, files, { mockResult } = {}) => suiteStep.redCheck(output, files, { mock: true, mockResult }),
    relatedTests: () => ({ files: [], reasons: {}, why: '' }),
    existingFiles: (cwd, files) => [...files],
    noteFailingOnMain: () => {},
    // no base check in a simulation: every failure on the base too stays pre-existing (#211)
    confirmedOnMain: () => null,
    // #736: no last green base in a simulation (the current base decides)
    lastGreenOnMain: () => null,
    // #200: no cargo in a simulation
    affectedCrates: async () => null,
    affectedTests: () => ({
      mode: 'affected', files: [...SIMULATED_FILES],
      reasons: { [SIMULATED_FILES[0]]: 'imports src/simulated.js', [SIMULATED_FILES[1]]: 'imports src/simulated.js (through src/simulated-user.js)' },
      changed: ['src/simulated.js'], slow: [], why: `${SIMULATED_FILES.length} test file(s) reach the 1 changed file(s) (simulated)`,
    }),
    captureScreenshots: (opts) => captureScreenshots({ ...opts, mock: true }),
    // runs and writes nothing: say what a real run would set
    writeProductVersion: ({ passthrough: _, ...opts }) => writeProductVersion({ ...opts, mock: true }),
    writeReleaseVersion: (opts) => writeReleaseVersion({ ...opts, mock: true }),
    writeReleaseNotes: (opts) => writeReleaseNotes({ ...opts, mock: true }),
    provider: () => ({ type: 'mock' }),
    // #159: nothing runs; the recorded outputs of visit `visit` (mockSequences.security_rerun: { <step>: [recording
    // per visit] }, the last one repeats; none: every tool clean, marked `unrecorded` so nothing is compared with it)
    // read by the Security tab's parsers
    async securityRerun({ tools, stepId, visit = 1 }) {
      const seq = sequences?.security_rerun?.[stepId];
      const recorded = Array.isArray(seq) && seq.length > 0;
      const recording = recorded ? seq[Math.min(Math.max(visit, 1), seq.length) - 1] : {};
      const out = await rerunTools(tools, async (toolId) => securityRun.recordedRun(toolId, recording));
      if (!recorded) for (const answer of Object.values(out)) answer.unrecorded = true;
      return out;
    },
    // #166: nothing is read or fetched; the E2E hook's facts (CRAFTORIO_E2E_DEPENDENCY_CHANGES), else null (skipped)
    dependencyCheckInputs: async () => {
      const changes = e2eDependencyChanges();
      return changes ? dependencyGuard.simulatedInputs(changes) : null;
    },
    // #414: no temp folder (a mock run changes nothing on disk it did not before)
    runTmp: () => null,
  };
}

module.exports = {
  MOCK_PROBES,
  real,
  simulated,
};
