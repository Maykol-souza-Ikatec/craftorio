// The security module's operations of the run's machine adapter (#353, moved out of engine/machine-actions.js, #177):
// `securityRerun` (#159, `type: security_rerun`: the security tools run again on the checkout with the Security tab's
// runners, or their recorded outputs in a simulation) and `dependencyCheckInputs` (#166, `type: dependency_check`:
// the checkout's package.json/package-lock.json against the merge-base's, each subfolder's when the root has none
// (#510: backend/, frontend/), with the real lookups; the E2E hook's facts
// in a simulation). They join the adapter through the run's step registry (engine/run/step-registry.js):
// machine-actions.js adds `real()` to its real adapter and `simulated({ sequences })` to its simulated one.

'use strict';

const fs = require('fs');
const path = require('path');
const { git, resolveBaseRef } = require('../../engine/worktree');
const { e2eDependencyChanges } = require('../../engine/simulation');
const dependencyGuard = require('./dependency-guard');
const { subfolders } = require('../project');
const securityRun = require('./security-run');
const securityTools = require('./security-tools');

// #159: each tool's answer, one after the other; a tool that fails or is missing says so and the others still run
/**
 * @param {string[]} toolIds
 * @param {(toolId: string) => Promise<{ raws: any[] }>} runOne
 * @returns {Promise<Record<string, any>>}
 */
async function rerunTools(toolIds, runOne) {
  /** @type {Record<string, any>} */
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
/** @param {(name: string) => string | null} read */
function snapshotOf(read) {
  /** @param {string | null} text */
  const parse = (text) => { try { return text ? JSON.parse(text) : null; } catch { return null; } };
  return { manifest: parse(read('package.json')) || {}, lock: parse(read('package-lock.json')) };
}

// #166: the registry the project's .npmrc names (`registry=`), or undefined (npm's public one)
/** @param {string} dir */
function projectRegistry(dir) {
  try {
    const m = /^\s*registry\s*=\s*(\S+)\s*$/m.exec(fs.readFileSync(path.join(dir, '.npmrc'), 'utf8'));
    return m ? m[1] : undefined;
  } catch { return undefined; }
}

// #166: every registry URL the project's .npmrc names (`registry=` and the scoped `@scope:registry=`, e.g.
// GitHub Packages): the hosts the dependency check takes as "from the registry"
/** @param {string} dir */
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
// #510: the folders whose package.json the check reads: the root ('') when it has one, else each subfolder
// one level down that has one (`backend/`, `frontend/`: independent Node projects), sorted; [] for none
/** @param {string} dir */
function manifestFolders(dir) {
  if (fs.existsSync(path.join(dir, 'package.json'))) return [''];
  return subfolders(dir, (sub) => fs.existsSync(path.join(sub, 'package.json')));
}

// #510: the subprojects' snapshots as one, read by the guard as a workspaces lock: each one's lock entries under
// its folder (`backend/node_modules/vitest`) and an entry `backend` with its manifest's dependency fields (its
// direct dependencies); a subproject without a lock gets one entry per manifest dependency (the range's version,
// as the guard reads a manifest alone). The root's own snapshot is returned as it is.
/** @param {{ folder: string, snap: { manifest: any, lock: any } }[]} parts */
function combinedSnapshot(parts) {
  if (parts.length === 1 && parts[0].folder === '') return parts[0].snap;
  /** @type {Record<string, any>} */
  const packages = {};
  for (const { folder, snap } of parts) {
    const own = Object.fromEntries(dependencyGuard.DEP_FIELDS.filter((f) => snap.manifest?.[f]).map((f) => [f, snap.manifest[f]]));
    const lock = snap.lock?.packages;
    if (lock && typeof lock === 'object') {
      for (const [key, e] of Object.entries(lock)) if (key) packages[`${folder}/${key}`] = e;
    } else {
      for (const { name, version } of dependencyGuard.manifestEntries(snap.manifest)) packages[`${folder}/node_modules/${name}`] = { version };
    }
    packages[folder] = { name: snap.manifest?.name || folder, ...own };
  }
  return { manifest: {}, lock: { lockfileVersion: 3, packages } };
}

/** @param {{ dir: string, base: string, signal?: any, remote?: boolean }} opts */
async function realDependencyInputs({ dir, base, signal, remote = true }) {
  const folders = manifestFolders(dir);
  if (!folders.length) return null;
  /** @param {string} folder @param {string} name */
  const rel = (folder, name) => (folder ? `${folder}/${name}` : name);
  /** @param {string} folder @param {string} name */
  const file = (folder, name) => path.join(dir, folder, name);
  const head = combinedSnapshot(folders.map((folder) => ({ folder, snap: snapshotOf((name) => (fs.existsSync(file(folder, name)) ? fs.readFileSync(file(folder, name), 'utf8') : null)) })));
  const ref = (base !== 'HEAD' && await resolveBaseRef(dir, base, { remote }))
    || (!String(base).startsWith('-') && await git(['rev-parse', '--verify', '--quiet', `${base}^{commit}`], dir).then(() => base, () => null));
  if (!ref) return { missingBase: base, head };
  const from = (await git(['merge-base', ref, 'HEAD'], dir).catch(() => '')) || ref;
  /** @type {Record<string, string | null>} */
  const baseText = {};
  for (const folder of folders) {
    for (const name of ['package.json', 'package-lock.json']) baseText[rel(folder, name)] = await git(['show', `${from}:${rel(folder, name)}`], dir).catch(() => null);
  }
  const baseSnap = combinedSnapshot(folders.map((folder) => ({ folder, snap: snapshotOf((name) => baseText[rel(folder, name)]) })));
  const dirs = folders.map((folder) => path.join(dir, folder));
  const facts = new Map();
  const registryUrl = projectRegistry(dir) || dirs.map(projectRegistry).find(Boolean);
  /** @param {string} name @param {string} version */
  const registry = (name, version) => {
    const key = `${name}@${version}`;
    if (!facts.has(key)) facts.set(key, securityRun.npmRegistryFacts(name, version, { registry: registryUrl, signal }));
    return facts.get(key);
  };
  const project = { folder: dir };
  return {
    base: baseSnap,
    head,
    registries: [...new Set([dir, ...dirs].flatMap(projectRegistries))],
    lookups: {
      /** @param {any[]} pkgs */
      osv: async (pkgs) => {
        const names = new Set(pkgs.map((p) => `${p.name}@${p.version}`));
        const { raws } = await securityRun.runTool('osv-scanner', { project, detected: securityTools.detect(project), signal });
        return raws.filter((r) => names.has(`${r.package}@${r.version}`)).map((r) => ({ name: r.package, version: r.version, ids: r.ids }));
      },
      /** @param {any[]} pkgs */
      signatures: async (pkgs) => {
        // #510: each subproject's own install is checked in its folder
        const invalid = [];
        for (const folder of dirs) invalid.push(...(await securityRun.npmAuditSignatures({ folder, signal })).invalid);
        const bad = new Set(invalid.map((e) => `${e.name}@${e.version}`));
        // an alias (`lodash@npm:other`): failed under its real name or the name it is installed under
        return pkgs.map((p) => ({ name: p.name, version: p.version, ok: !bad.has(`${p.name}@${p.version}`) && !(p.alias && bad.has(`${p.alias}@${p.version}`)) }));
      },
      registry,
      /** @param {string} name @param {string} version */
      installScript: async (name, version) => (await registry(name, version)).installScript,
    },
  };
}

// the real adapter's operations
function real() {
  return {
    // #159 `type: security_rerun`: the security tools run again on the checkout → { <tool id>: { raws } | { error, not_installed? } };
    // gitleaks reads the checkout's files as they are now (`target`: the finding's file), not the history
    securityRerun: ({ tools, folder, repo, target = '', signal }) => rerunTools(tools, (toolId) => {
      const project = { folder, repo };
      return securityRun.runTool(toolId, { project, detected: securityTools.detect(project), signal, checkout: { target } });
    }),
    // #166 `type: dependency_check`: { base, head, lookups } of the checkout against `base`, or null (no package.json);
    // #395 { missingBase, head } when `base` exists neither locally nor on origin
    /** @param {{ dir: string, base: string, signal?: any, remote?: boolean }} opts */
    dependencyCheckInputs: (opts) => realDependencyInputs(opts),
  };
}

// the simulated adapter's operations; sequences: the run's mockSequences
/** @param {{ sequences?: any }} [options] */
function simulated({ sequences = null } = {}) {
  return {
    // #159: nothing runs; the recorded outputs of visit `visit` (mockSequences.security_rerun: { <step>: [recording
    // per visit] }, the last one repeats; none: every tool clean, marked `unrecorded` so nothing is compared with it)
    // read by the Security tab's parsers
    /** @param {{ tools: string[], stepId: string, visit?: number }} opts */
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
  };
}

module.exports = {
  real,
  simulated,
};
