// @ts-check
// The Security tab's runners (#154): one tool run on a project's folder → { raws, meta } (the raw findings of
// security-parsers.js; meta: { head, simulated, skipped }). Free and deterministic: no agent, no model.
// - npm-audit: `npm audit --json` (`pnpm audit --json` with a pnpm lock), read with the lock file;
// - osv-scanner: `osv-scanner --format json --recursive .`;
// - gitleaks: the whole history through engine/secret-scan.js (redacted: a value never leaves gitleaks); #159
//   `checkout`: the checkout's files as they are now (a Security run's final check);
// - platform-alerts: GitHub's Dependabot, code scanning and secret scanning alerts through `gh api`. A feed the
//   repository has turned off is skipped (meta.skipped), the others still answer; the secret scanning feed is
//   read through a --jq filter that leaves the secret itself out.
// #155 (phase 2): semgrep (`semgrep scan --json --config p/default --metrics off .`), trivy (`trivy fs --format json
// --scanners vuln,misconfig`), zizmor (`zizmor --format json --offline .`, 10-14 = findings), actionlint
// (`actionlint -format '{{json .}}'`, 1 = findings), electronegativity (`-i . -o <tmp>.sarif`, the file read, its
// stdout as fallback). Not covered: `trivy image` / `trivy config` and Kubernetes manifests.
// #166 (a run's dependency check, domains/security/dependency-guard.js): npmAuditSignatures (`npm audit signatures
// --json`) and npmRegistryFacts (npm's registry and download counts: publish time, maintainers, install scripts).
// `find(cli)` resolves a CLI ({ file } or null) and `exec(file, args, { cwd, timeoutMs })` runs one
// ({ code, stdout, stderr }, never rejecting on an exit code): the service passes the machine's, a test its own.
// `simulated`: nothing is started, the recorded outputs of security-demo.js are parsed instead (a CLI the
// E2E hook made missing is still missing). A missing CLI throws an error with `code: 'not_installed'`.

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execShim } = require('../machine/shell');
const { resolveCommandAsync } = require('../../engine/providers');
const { simulatedState } = require('../machine/simulated-clis');
const secretScan = require('../../engine/secret-scan');
const { demoOutputs } = require('./security-demo');
const parsers = require('./security-parsers');
const { ALERTS_PLATFORM, toolOf } = require('./security-tools');

const TIMEOUT_MS = 5 * 60e3;
const MAX_BUFFER = 64 * 1024 * 1024;
const MAX_SECRET_LOCATIONS = 20;
// osv-scanner: 1 = vulnerabilities found, 128 = no package found to scan
const OSV_FOUND = 1;
const OSV_NOTHING = 128;
// zizmor ends with 10-14 when it found something (by the highest severity)
const ZIZMOR_FOUND = [10, 11, 12, 13, 14];
// Semgrep's rule set: the Registry's default pack, fetched by Semgrep itself (Craftorio ships no rule). Its rules
// are under the Semgrep Rules License (free to run on one's own code; the owner decides before shipping another).
const SEMGREP_RULES = 'p/default';
// what gh says of a feed that is off (or that the token may not read) for this repository
const FEED_OFF = /HTTP 40[34]|not enabled|is disabled|no analysis found|Advanced Security|archived/i;
const SECRET_FIELDS = '[.[] | {number, state, secret_type, secret_type_display_name, html_url}]';
const LOCATION_FIELDS = '[.[] | select(.type == "commit") | .details | {path, start_line, commit_sha}] | .[0]';

/** The machine's CLI `cli`, or null (also where the E2E hook makes it missing, simulation only, until #196 a simulated install). */
async function findCli(cli) {
  if (simulatedState(cli) === 'missing') return null;
  return resolveCommandAsync(cli);
}

/**
 * Runs `file args` → { code, stdout, stderr }; a process that did not end by itself has `failed`.
 * @param {string} file @param {string[]} args @param {{ cwd?: string, timeoutMs?: number, signal?: AbortSignal }} [opts]
 */
function execCli(file, args, { cwd, timeoutMs = TIMEOUT_MS, signal } = {}) {
  return new Promise((resolve) => {
    execShim(file, args, { cwd, signal, timeout: timeoutMs, windowsHide: true, maxBuffer: MAX_BUFFER }, (err, stdout, stderr) => {
      const code = err ? err.code : 0;
      const failed = err && typeof code !== 'number' ? (err.killed ? `it was stopped after ${Math.round(timeoutMs / 60e3)} minutes` : String(code || err.message)) : '';
      resolve({ code: typeof code === 'number' ? code : -1, stdout: String(stdout || ''), stderr: String(stderr || ''), failed });
    });
  });
}

function notInstalled(cli) {
  return Object.assign(new Error(`${cli} is not installed`), { code: 'not_installed', cli });
}

const lastLine = (text) => String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).pop() || '';
const failure = (what, ended) => new Error(`${what} failed (${ended.failed || `exit code ${ended.code}`}${lastLine(ended.stderr) ? `: ${lastLine(ended.stderr).slice(0, 300)}` : ''})`);

function parseJson(text) {
  try { return JSON.parse(text); } catch { return undefined; }
}

function readJsonFile(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

// ---- the tools --------------------------------------------------------------------------------

async function npmAudit({ project, detected, find, exec, signal }) {
  const cli = detected.packageManager || 'npm';
  const found = await find(cli);
  if (!found) throw notInstalled(cli);
  const ended = await exec(found.file, ['audit', '--json'], { cwd: project.folder, signal });
  const report = parseJson(ended.stdout);
  // npm ends with 1 when it found something: the report decides, not the exit code
  if (report === undefined || ended.failed) throw failure(`${cli} audit`, ended);
  const lock = cli === 'npm' && detected.npmLock ? readJsonFile(path.join(project.folder, detected.npmLock)) : null;
  return { raws: parsers.parseNpmAudit(report, lock, detected.npmLock || '') };
}

async function osvScanner({ project, find, exec, signal }) {
  const found = await find('osv-scanner');
  if (!found) throw notInstalled('osv-scanner');
  const ended = await exec(found.file, ['--format', 'json', '--recursive', '.'], { cwd: project.folder, signal });
  if (ended.code === OSV_NOTHING) return { raws: [] };
  const report = parseJson(ended.stdout);
  if (ended.failed || ![0, OSV_FOUND].includes(ended.code) || report === undefined) throw failure('OSV-Scanner', ended);
  return { raws: parsers.parseOsv(report, project.folder) };
}

// ---- phase 2 (#155) ---------------------------------------------------------------------------

/**
 * Runs `cli args` in the project's folder and parses its JSON stdout: an exit code out of `okCodes`, a process
 * that did not end by itself or a stdout that is not JSON fails (an empty stdout is `empty`).
 * @param {{ project: any, find: Function, exec: Function, signal?: AbortSignal }} ctx
 * @param {{ cli: string, label: string, args: string[], okCodes: number[], empty?: any }} how
 */
async function jsonRun({ project, find, exec, signal }, { cli, label, args, okCodes, empty = undefined }) {
  const found = await find(cli);
  if (!found) throw notInstalled(cli);
  const ended = await exec(found.file, args, { cwd: project.folder, signal });
  const report = !String(ended.stdout || '').trim() && empty !== undefined ? empty : parseJson(ended.stdout);
  if (ended.failed || !okCodes.includes(ended.code) || report === undefined) throw failure(label, ended);
  return report;
}

async function semgrep(ctx) {
  // 0 = scanned (findings or not), 1 accepted too (findings with --error, not passed); Semgrep's metrics stay off
  const report = await jsonRun(ctx, { cli: 'semgrep', label: 'Semgrep', args: ['scan', '--json', '--config', SEMGREP_RULES, '--metrics', 'off', '.'], okCodes: [0, 1] });
  return { raws: parsers.parseSemgrep(report, ctx.project.folder) };
}

async function trivy(ctx) {
  const report = await jsonRun(ctx, { cli: 'trivy', label: 'Trivy', args: ['fs', '--format', 'json', '--scanners', 'vuln,misconfig', '--quiet', '.'], okCodes: [0] });
  return { raws: parsers.parseTrivy(report, ctx.project.folder) };
}

async function zizmor(ctx) {
  const report = await jsonRun(ctx, { cli: 'zizmor', label: 'zizmor', args: ['--format', 'json', '--offline', '.'], okCodes: [0, ...ZIZMOR_FOUND], empty: [] });
  return { raws: parsers.parseZizmor(report, ctx.project.folder) };
}

async function actionlint(ctx) {
  // 1 = errors found; nothing found may print nothing at all
  const report = await jsonRun(ctx, { cli: 'actionlint', label: 'actionlint', args: ['-format', '{{json .}}'], okCodes: [0, 1], empty: [] });
  return { raws: parsers.parseActionlint(report) };
}

// Electronegativity writes its report to the file after -o (SARIF by the extension); its stdout is the fallback
async function electronegativity({ project, find, exec, signal }) {
  const found = await find('electronegativity');
  if (!found) throw notInstalled('electronegativity');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'craftorio-electronegativity-'));
  try {
    const out = path.join(dir, 'report.sarif');
    const ended = await exec(found.file, ['-i', '.', '-o', out], { cwd: project.folder, signal });
    const report = readJsonFile(out) ?? parseJson(ended.stdout);
    if (ended.failed || ended.code !== 0 || report === undefined) throw failure('Electronegativity', ended);
    return { raws: parsers.parseElectronegativity(report, project.folder) };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// #166: `npm audit signatures --json` in `folder` (its installed dependencies) → { invalid: [{ name, version }],
// missing: [{ name, version }] }; npm ends with 1 when a signature is invalid: the report decides
async function npmAuditSignatures({ folder, find = findCli, exec = execCli, signal = undefined }) {
  const found = await find('npm');
  if (!found) throw notInstalled('npm');
  const ended = await exec(found.file, ['audit', 'signatures', '--json'], { cwd: folder, signal });
  const report = parseJson(ended.stdout);
  if (ended.failed || !report || typeof report !== 'object') throw failure('npm audit signatures', ended);
  const list = (items) => (Array.isArray(items) ? items : []).map((e) => ({ name: String(e?.name || ''), version: String(e?.version || '') })).filter((e) => e.name);
  return { invalid: list(report.invalid), missing: list(report.missing) };
}

const REGISTRY = 'https://registry.npmjs.org';
const DOWNLOADS = 'https://api.npmjs.org/downloads/point/last-week';
const FETCH_TIMEOUT_MS = 15e3;
const INSTALL_SCRIPTS = ['preinstall', 'install', 'postinstall'];

/** @param {string} url @param {Function} fetchFn @param {AbortSignal | null} [signal] */
async function fetchJson(url, fetchFn, signal = null) {
  const timeout = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  const res = await fetchFn(url, { headers: { accept: 'application/json' }, signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return res.json();
}

const maintainerNames = (v) => (Array.isArray(v?.maintainers) ? v.maintainers : []).map((m) => String(m?.name || m?.email || '')).filter(Boolean).sort().join(',');

/**
 * #166: what npm's registry says of `name@version` → { publishedAt, weeklyDownloads, maintainerChangedAt,
 * installScript }. maintainerChangedAt: this version's publish time when its maintainers differ from the
 * version published before it. `fetchFn`: the global fetch, a test's own. `registry`: the project's (its
 * .npmrc's), npm's public one by default; the download counts exist only on npm's public registry.
 * `signal`: the run's (stopping it stops the lookup).
 * @param {string} name @param {string} version @param {{ fetchFn?: Function, registry?: string, signal?: AbortSignal | null }} [opts]
 */
async function npmRegistryFacts(name, version, { fetchFn = globalThis.fetch, registry = REGISTRY, signal = null } = {}) {
  const id = encodeURIComponent(name).replace(/^%40/, '@');
  const from = String(registry || REGISTRY).replace(/\/+$/, '');
  const doc = await fetchJson(`${from}/${id}`, fetchFn, signal);
  const time = doc?.time || {};
  const v = doc?.versions?.[version];
  const prior = Object.keys(doc?.versions || {}).filter((x) => x !== version && time[x] && time[x] < (time[version] || ''))
    .sort((a, b) => String(time[a]).localeCompare(String(time[b]))).pop();
  const changed = v && prior && maintainerNames(v) !== maintainerNames(doc.versions[prior]);
  const scripts = INSTALL_SCRIPTS.map((s) => v?.scripts?.[s]).filter(Boolean);
  let weeklyDownloads = null;
  if (from === REGISTRY) {
    try { weeklyDownloads = Number((await fetchJson(`${DOWNLOADS}/${id}`, fetchFn, signal))?.downloads); } catch { weeklyDownloads = null; }
  }
  return {
    publishedAt: time[version] || null,
    weeklyDownloads: Number.isFinite(weeklyDownloads) ? weeklyDownloads : null,
    maintainerChangedAt: changed ? time[version] : null,
    installScript: scripts.length ? scripts.join(' && ') : null,
  };
}

/**
 * gitleaks over the history, or (#159 `checkout`) over the checkout's current files only.
 * @param {{ project: any, find: Function, signal?: AbortSignal, checkout?: { target?: string } | null }} opts
 */
async function gitleaks({ project, find, signal, checkout = null }) {
  const found = await find('gitleaks');
  if (!found) throw notInstalled('gitleaks');
  const out = checkout
    ? await secretScan.scanFolder({ dir: project.folder, file: found.file, target: checkout.target || '', signal })
    : await secretScan.scanSecrets({ dir: project.folder, file: found.file, range: await secretScan.commitRange(project.folder, { since: '' }), signal });
  if (out.status === 'error' || (out.status === 'fail' && !out.findings.length)) throw new Error(out.message);
  return { raws: parsers.parseGitleaks(out.findings) };
}

/**
 * One feed of the repository's alerts: its list, or null when the repository has it off.
 * @param {string} gh @param {Function} exec @param {string} apiPath @param {{ jq?: string | null, signal?: AbortSignal }} [opts]
 */
async function feed(gh, exec, apiPath, { jq = null, signal } = {}) {
  const ended = await exec(gh, ['api', '-H', 'Accept: application/vnd.github+json', apiPath, ...(jq ? ['--jq', jq] : [])], { signal });
  if (ended.code === 0 && !ended.failed) {
    const list = parseJson(ended.stdout);
    return Array.isArray(list) ? list : [];
  }
  if (FEED_OFF.test(ended.stderr) || FEED_OFF.test(ended.stdout)) return null;
  throw failure('gh api', ended);
}

async function platformAlerts({ detected, find, exec, signal }) {
  if (detected.host !== ALERTS_PLATFORM.host || !detected.repo) throw new Error(`The project has no ${ALERTS_PLATFORM.label} repository.`);
  const found = await find(ALERTS_PLATFORM.cli);
  if (!found) throw notInstalled(ALERTS_PLATFORM.cli);
  const base = `repos/${detected.repo}`;
  const list = (name, opts = {}) => feed(found.file, exec, `${base}/${name}/alerts?state=open&per_page=100`, { ...opts, signal });
  const dependabot = await list('dependabot');
  const codeScanning = await list('code-scanning');
  const secrets = await list('secret-scanning', { jq: SECRET_FIELDS });
  for (const alert of (secrets || []).slice(0, MAX_SECRET_LOCATIONS)) {
    const ended = await exec(found.file, ['api', `${base}/secret-scanning/alerts/${Number(alert.number)}/locations?per_page=10`, '--jq', LOCATION_FIELDS], { signal });
    const place = ended.code === 0 ? parseJson(ended.stdout) : null;
    if (place && typeof place === 'object') alert.location = place;
  }
  const skipped = [['dependabot', dependabot], ['code-scanning', codeScanning], ['secret-scanning', secrets]].filter(([, l]) => l === null).map(([name]) => name);
  return {
    raws: [...parsers.parseDependabot(dependabot || []), ...parsers.parseCodeScanning(codeScanning || []), ...parsers.parseSecretScanning(secrets || [])],
    meta: { skipped },
  };
}

const RUNNERS = {
  actionlint,
  electronegativity,
  gitleaks,
  'npm-audit': npmAudit,
  'osv-scanner': osvScanner,
  'platform-alerts': platformAlerts,
  semgrep,
  trivy,
  zizmor,
};

// the recorded outputs through the same parsers; the tool's CLI still has to be there
async function simulatedRun(toolId, { detected }) {
  const cli = cliOf(toolId, detected);
  if (cli && simulatedState(cli) === 'missing') throw notInstalled(cli);
  return { ...recordedRun(toolId, demoOutputs()), ...(toolId === 'platform-alerts' ? { meta: { skipped: [] } } : {}) };
}

/**
 * #159: tool `toolId`'s raw findings in a recording of security-demo.js demoOutputs()'s shape ({ npmAudit, npmLock,
 * osv, gitleaks, alerts, and #155's semgrep, trivy, zizmor, actionlint, electronegativity }); a tool the recording lacks reports nothing. → { raws }
 * @param {string} toolId @param {Record<string, any>} rec
 */
function recordedRun(toolId, rec) {
  const r = rec || {};
  if (toolId === 'npm-audit') return { raws: r.npmAudit ? parsers.parseNpmAudit(r.npmAudit, r.npmLock) : [] };
  if (toolId === 'osv-scanner') return { raws: r.osv ? parsers.parseOsv(r.osv) : [] };
  if (toolId === 'gitleaks') return { raws: parsers.parseGitleaks(r.gitleaks || []) };
  if (toolId === 'semgrep') return { raws: parsers.parseSemgrep(r.semgrep) };
  if (toolId === 'trivy') return { raws: parsers.parseTrivy(r.trivy) };
  if (toolId === 'zizmor') return { raws: parsers.parseZizmor(r.zizmor) };
  if (toolId === 'actionlint') return { raws: parsers.parseActionlint(r.actionlint) };
  if (toolId === 'electronegativity') return { raws: parsers.parseElectronegativity(r.electronegativity) };
  const a = r.alerts || {};
  return { raws: [...parsers.parseDependabot(a.dependabot || []), ...parsers.parseCodeScanning(a.codeScanning || []), ...parsers.parseSecretScanning(a.secretScanning || [])] };
}

/**
 * Runs tool `toolId` on `project` ({ folder, repo }). `detected`: security-tools.js detect(project). #159
 * `checkout` ({ target }: a file or folder, '' = all): gitleaks reads the checkout's files as they are now, not the history.
 * @returns {Promise<{ raws: object[], meta: { simulated: boolean, skipped?: string[] } }>}
 */
async function runTool(toolId, { project, detected, find = findCli, exec = execCli, simulated = false, signal = undefined, checkout = null }) {
  const run = RUNNERS[toolId];
  if (!run) throw new Error(`The tool ${toolId} does not run yet.`);
  const out = simulated ? await simulatedRun(toolId, { detected }) : await run({ project, detected, find, exec, signal, checkout });
  return { raws: out.raws, meta: { ...(out.meta || {}), simulated } };
}

/** The CLI tool `toolId` needs for a project of these facts (npm audit follows the lock file), or null. */
function cliOf(toolId, detected) {
  return toolId === 'npm-audit' ? detected?.packageManager || 'npm' : toolOf(toolId)?.cli || null;
}

module.exports = {
  cliOf,
  execCli,
  findCli,
  npmAuditSignatures,
  npmRegistryFacts,
  recordedRun,
  runTool,
};
