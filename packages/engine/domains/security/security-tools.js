// @ts-check
// The Security tab's tools (#153, phase 1 #154): the registry (`TOOLS`: id, name, category, phase, the CLI
// each one needs) and which of them apply to a project (`detect` reads the project's folder for lock files,
// a Dockerfile, CI workflows, an Electron dependency; `toolsFor` turns that into a row per tool with what
// suggested it; `rowOf` adds its state from what the service knows of it). Phase 1 tools run (npm audit, OSV-Scanner, gitleaks on the whole history, the platform's
// alerts); the tools of the later phases (#155, #156) are listed as `soon` and never run. Nothing here
// starts a process: the runners are security-run.js.

'use strict';

const fs = require('fs');
const path = require('path');
const Platforms = require('@craftorio/shared/platforms');

// the platform whose alerts are read today (Dependabot, code scanning, secret scanning): GitHub, the first adapter
const ALERTS_PLATFORM = Platforms.PLATFORMS[0];

/** @typedef {{ id: string, name: string, category: string, phase: number, cli: string | null }} Tool */

/** @type {Tool[]} */
const TOOLS = [
  { id: 'npm-audit', name: 'npm audit', category: 'dependencies', phase: 1, cli: 'npm' },
  { id: 'osv-scanner', name: 'OSV-Scanner', category: 'dependencies', phase: 1, cli: 'osv-scanner' },
  { id: 'gitleaks', name: 'gitleaks', category: 'secrets', phase: 1, cli: 'gitleaks' },
  { id: 'platform-alerts', name: `${ALERTS_PLATFORM.label} alerts`, category: 'platform', phase: 1, cli: ALERTS_PLATFORM.cli },
  { id: 'semgrep', name: 'Semgrep', category: 'code', phase: 2, cli: 'semgrep' },
  { id: 'electronegativity', name: 'Electronegativity', category: 'code', phase: 2, cli: 'electronegativity' },
  { id: 'trivy', name: 'Trivy', category: 'container', phase: 2, cli: 'trivy' },
  { id: 'zizmor', name: 'zizmor', category: 'container', phase: 2, cli: 'zizmor' },
  { id: 'scorecard', name: 'OpenSSF Scorecard', category: 'posture', phase: 3, cli: 'scorecard' },
  { id: 'licenses', name: 'Licenses', category: 'posture', phase: 3, cli: null },
  { id: 'zap-baseline', name: 'OWASP ZAP baseline', category: 'posture', phase: 3, cli: null },
];

// the phase whose tools run today; a later phase's tools are listed as coming
const AVAILABLE_PHASE = 1;

// the lock files npm audit reads, and the package manager of each
const NPM_LOCKS = [['package-lock.json', 'npm'], ['npm-shrinkwrap.json', 'npm'], ['pnpm-lock.yaml', 'pnpm']];
// the lock files OSV-Scanner knows that are looked for at the project's top folder
const OSV_LOCKS = [
  'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'requirements.txt', 'poetry.lock', 'Pipfile.lock', 'uv.lock',
  'Cargo.lock', 'go.mod', 'pom.xml', 'gradle.lockfile', 'composer.lock', 'Gemfile.lock', 'packages.lock.json',
];
const CODE_EXTENSIONS = new Set(['.js', '.jsx', '.ts', '.tsx', '.py', '.go', '.java', '.cs', '.rb', '.php']);
const CODE_FOLDERS = ['.', 'src', 'lib', 'app'];

const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const names = (dir) => { try { return fs.readdirSync(dir); } catch { return []; } };

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}


/**
 * What the project's folder says about which tools apply. Reads file names and package.json only.
 * @param {{ folder?: string, repo?: string }} project
 */
function detect(project) {
  const folder = String(project?.folder || '');
  const top = folder && isDir(folder) ? names(folder) : [];
  const has = (name) => top.includes(name) && isFile(path.join(folder, name));
  const npmLock = NPM_LOCKS.find(([name]) => has(name)) || null;
  const pkg = has('package.json') ? readJson(path.join(folder, 'package.json')) : null;
  const deps = { ...(pkg?.dependencies || {}), ...(pkg?.devDependencies || {}) };
  const workflows = path.join(folder, '.github', 'workflows');
  const code = CODE_FOLDERS.map((d) => names(path.join(folder, d)).find((n) => CODE_EXTENSIONS.has(path.extname(n)))).find(Boolean) || null;
  return {
    exists: !!top.length,
    npmLock: npmLock ? npmLock[0] : null,
    packageManager: npmLock ? npmLock[1] : null,
    lockfiles: OSV_LOCKS.filter(has),
    git: top.includes('.git'),
    platform: Platforms.projectPlatform(project)?.id || null,
    host: Platforms.parseRepoUrl(project?.repo)?.host || '',
    repo: Platforms.parseRepoUrl(project?.repo)?.path || '',
    dockerfile: top.find((n) => /^Dockerfile(\..+)?$/i.test(n) && isFile(path.join(folder, n))) || null,
    workflows: isDir(workflows) && names(workflows).some((n) => /\.ya?ml$/i.test(n)),
    electron: 'electron' in deps,
    code,
    web: !!pkg && ['react', 'vue', 'svelte', 'next', 'express', 'fastify', 'koa', 'vite'].some((d) => d in deps),
  };
}

// what suggested each tool for a project of these facts, null when the tool does not apply
const SUGGESTED_BY = {
  'npm-audit': (d) => d.npmLock,
  'osv-scanner': (d) => d.lockfiles[0] || null,
  gitleaks: (d) => (d.git ? 'git' : null),
  'platform-alerts': (d) => (d.host === ALERTS_PLATFORM.host && d.repo ? `${d.host}/${d.repo}` : null),
  semgrep: (d) => d.code,
  electronegativity: (d) => (d.electron ? 'package.json' : null),
  trivy: (d) => d.dockerfile,
  zizmor: (d) => (d.workflows ? '.github/workflows' : null),
  scorecard: (d) => (d.platform && d.repo ? d.repo : null),
  licenses: (d) => d.lockfiles[0] || null,
  'zap-baseline': (d) => (d.web ? 'package.json' : null),
};

/**
 * A row per tool for a project: { id, name, category, phase, cli, soon, applies, suggestedBy }.
 * `suggestedBy` is the file or fact that suggested it ('git' for a git repository), null when it does not apply.
 * @param {ReturnType<typeof detect>} detected
 */
function toolsFor(detected) {
  return TOOLS.map((tool) => {
    const suggestedBy = SUGGESTED_BY[tool.id]?.(detected) || null;
    return { ...tool, soon: tool.phase > AVAILABLE_PHASE, applies: !!suggestedBy, suggestedBy };
  });
}

/**
 * A tool's row as the tab reads it: toolsFor's row with its state (soon, not_applicable, running, queued,
 * not_installed, failed, never, stale, ok), its last run and how to install a missing CLI.
 * `facts`: { cli, saved (the store's entry of the tool), installed, job ('running' | 'queued' | null),
 * commitsSince, stale, install: { command, text, textKey } }.
 * @param {any} tool
 * @param {{ cli?: string | null, saved?: any, installed?: boolean, job?: string | null, commitsSince?: number | null, stale?: boolean, install?: { command?: string | null, text?: string | null, textKey?: string | null } }} [facts]
 */
function rowOf(tool, { cli = tool.cli, saved = null, installed = true, job = null, commitsSince = null, stale = false, install = {} } = {}) {
  const row = {
    ...tool, cli, installed: null, installCommand: null, installText: null, installTextKey: null,
    lastRun: saved?.lastRun || null, durationMs: saved?.durationMs ?? null, count: saved?.count ?? null, commitsSince: null,
    error: saved?.status === 'failed' ? saved.error || 'failed' : null, simulated: !!saved?.simulated, skipped: saved?.skipped || [],
  };
  if (tool.soon) return { ...row, state: 'soon' };
  if (!tool.applies) return { ...row, state: 'not_applicable' };
  if (job) return { ...row, installed: true, state: job };
  if (!installed) return { ...row, installed: false, state: 'not_installed', installCommand: install.command || null, installText: install.command ? null : install.text || null, installTextKey: install.command ? null : install.textKey || null };
  if (row.error) return { ...row, installed: true, state: 'failed' };
  if (!row.lastRun) return { ...row, installed: true, state: 'never' };
  return { ...row, installed: true, commitsSince, state: stale ? 'stale' : 'ok' };
}

/** The tool of `id`, or null. */
const toolOf = (id) => TOOLS.find((t) => t.id === id) || null;

/** The ids of the tools that run today. */
const runnableIds = () => TOOLS.filter((t) => t.phase <= AVAILABLE_PHASE).map((t) => t.id);

module.exports = {
  ALERTS_PLATFORM,
  AVAILABLE_PHASE,
  detect,
  rowOf,
  runnableIds,
  toolOf,
  TOOLS,
  toolsFor,
};
