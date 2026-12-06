// @ts-check
// #286: a project's release process, read from its files at import and on demand (the Releases screen's "Release
// process" card, the project wizard's analysis step): its tags (#274 readTags), .github/workflows, .gitlab-ci.yml,
// .changeset, package.json (version, a semantic-release `release` key), semantic-release / release-please configs and
// its CHANGELOG. Read-only and offline: only the files and the local git tags are read, never the platform, and
// nothing in the folder is written. Each finding carries a suggested change the owner may Apply, which files an issue
// of type ci (packages/engine/service/areas/releases.js applyReleaseSuggestion); nothing is applied here.
//   analyzeReleaseProcess(folder, { tags })  → { flow, pieces, findings }; `tags` the tag names (read from the folder's
//                                       git repository when omitted, [] outside one). flow: rc-stable (-rc.N tags) >
//                                       per-merge (semantic-release, release-please, a CI publish on push to main) >
//                                       train (a scheduled release workflow) > milestone (CI on tag pushes) > manual.
//                                       pieces: { ci: github|gitlab|null, ciOnTag, versioning, changelog, signing,
//                                       tagger: tool (semantic-release, release-please) | ci (a job publishing on push
//                                       to main or on a schedule) | person }.
//                                       findings: [{ id, title, suggestion: { title, body } }], ids the FINDINGS keys:
//                                       no-changelog | no-tag-build (no tag job, no CI publish, no release tool) |
//                                       prerelease-latest | versions-out-of-sync.
//   The CI files are read by engine/ci-triggers.js (ciFiles, githubEvents, BASE_BRANCHES).
//   flowSuggestion(flow)               → { title, body } of the "change flow" issue (a RELEASE_FLOWS flow)

const fs = require('fs');
const path = require('path');
const github = require('@craftorio/shared/platforms/github');
const gitlab = require('@craftorio/shared/platforms/gitlab');
const {
  BASE_BRANCHES,
  ciFiles,
  githubEvents,
  GITLAB_CI_FILE,
  INVALID,
} = require('../../engine/ci-triggers');
const { git } = require('../../engine/worktree');
const { readTags } = require('./release-import');
const {
  newestStableSemver,
  releaseSemver,
} = require('./semver');

const RC_TAG = /-rc\.?\d+$/i;
const PUBLISH = /\b(npm|pnpm|yarn)\s+publish\b|\bgh\s+release\s+create\b|\bgit\s+tag\b|changesets\/action|\bsemantic-release\b/;
const SIGNING = /\bsha256sum\b|SHA256SUMS|\bchecksums?\b|\bcosign\b|\bgpg\s+--detach-sign\b|\bminisign\b/i;
const SEMANTIC_RELEASE_FILES = ['.releaserc', '.releaserc.json', '.releaserc.yaml', '.releaserc.yml', '.releaserc.js', '.releaserc.cjs', 'release.config.js', 'release.config.cjs', 'release.config.mjs'];
const CHANGELOG_FILES = ['CHANGELOG.md', 'CHANGES.md', 'HISTORY.md'];

const readText = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return null; } };
const exists = (file) => { try { return fs.statSync(file).isFile(); } catch { return false; } };
const readJson = (file) => { try { return JSON.parse(readText(file) || ''); } catch { return null; } };
const listOf = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]).map(String);

/** The GitHub workflows' release facts (engine/ci-triggers.js reads the files): tags, schedule, publish on main. */
function readGithub(files) {
  const workflows = files.filter((f) => f.file !== GITLAB_CI_FILE);
  if (!workflows.length) return null;
  const out = { onTag: false, schedule: false, mainPublish: false, releaseText: '' };
  for (const { doc, text } of workflows) {
    if (doc === INVALID) continue;
    const on = githubEvents(doc);
    const push = on.push && typeof on.push === 'object' ? on.push : {};
    const onTag = 'tags' in push || 'release' in on;
    const schedule = 'schedule' in on && PUBLISH.test(text);
    const mainPublish = listOf(push.branches).some((b) => BASE_BRANCHES.includes(b)) && PUBLISH.test(text);
    if (onTag || schedule || mainPublish) out.releaseText += `${text}\n`;
    out.onTag ||= onTag;
    out.schedule ||= schedule;
    out.mainPublish ||= mainPublish;
  }
  return out;
}

/** .gitlab-ci.yml's release facts, from its text (rules and `only:` vary too much for a structural read). */
function readGitlab(files) {
  const text = files.find((f) => f.file === GITLAB_CI_FILE)?.text;
  if (text == null) return null;
  return {
    onTag: /\$CI_COMMIT_TAG\b|^\s*-\s*tags\s*$|only:\s*\[?\s*tags/m.test(text),
    schedule: /\$CI_PIPELINE_SOURCE\s*==\s*["']schedule["']/.test(text) && PUBLISH.test(text),
    mainPublish: /\$CI_DEFAULT_BRANCH\b|\$CI_COMMIT_BRANCH\s*==\s*["']?(main|master)/.test(text) && PUBLISH.test(text),
    releaseText: text,
  };
}

/** The versioning tool configured: semantic-release, release-please, changesets or manual. */
function versioningOf(folder, pkg) {
  if ((pkg && pkg.release) || SEMANTIC_RELEASE_FILES.some((f) => exists(path.join(folder, f)))) return 'semantic-release';
  if (exists(path.join(folder, 'release-please-config.json'))) return 'release-please';
  if (exists(path.join(folder, '.changeset', 'config.json'))) return 'changesets';
  return 'manual';
}

const FINDINGS = {
  'no-changelog': {
    title: 'No changelog: releases ship without a written list of changes',
    suggestion: {
      title: 'Add a changelog to the release process',
      body: 'The repository has no CHANGELOG.md and no tool writing one (changesets, semantic-release, release-please). '
        + 'Add changesets (a `.changeset/config.json` and a step that runs `changeset version`) or another changelog '
        + 'source, so each release lists what changed.',
    },
  },
  'no-tag-build': {
    title: 'No tag-triggered build: tagging a release builds and publishes nothing',
    suggestion: {
      title: 'Build and publish releases from a tag-triggered CI job',
      body: 'No CI job runs when a release tag is pushed, and no release tool (semantic-release, release-please) tags '
        + 'and publishes. Add a pipeline triggered by version tags (GitHub Actions `on: push: tags: [\'v*\']`, GitLab '
        + '`rules: - if: $CI_COMMIT_TAG`) that builds, tests and publishes the release.',
    },
  },
  'prerelease-latest': {
    title: 'Release candidates are published as latest',
    suggestion: {
      title: 'Publish release candidates under a prerelease dist-tag',
      body: 'The repository tags release candidates (-rc.N) but its release job runs `npm publish` without `--tag`, so '
        + 'a candidate becomes the `latest` version users install. Publish prereleases with `npm publish --tag next` '
        + '(and mark the platform release as a prerelease).',
    },
  },
  'versions-out-of-sync': {
    title: 'package.json version and the newest release tag differ',
    suggestion: {
      title: 'Keep the package version in sync with the release tags',
      body: 'The version in package.json is not the newest stable release tag. Bump the version as part of the release '
        + '(changesets `changeset version`, `npm version`) so the tag and the package always name the same release.',
    },
  },
};

/** A finding of `id`, its texts with `detail` appended to the suggestion's body. */
function finding(id, detail = '') {
  const f = FINDINGS[id];
  return { id, title: f.title, suggestion: { title: f.suggestion.title, body: detail ? `${f.suggestion.body}\n\n${detail}` : f.suggestion.body } };
}

/**
 * The project's release process, read from its files.
 * @param {string} folder
 * @param {{ tags?: string[] }} [opts]
 */
async function analyzeReleaseProcess(folder, { tags } = {}) {
  const names = Array.isArray(tags) ? tags.map(String) : (await readTags(folder, git)).map((t) => t.tag);
  const pkg = readJson(path.join(folder, 'package.json'));
  const files = ciFiles(folder);
  const gh = readGithub(files);
  const gl = readGitlab(files);
  const ci = [gh, gl].flatMap((c) => (c ? [c] : []));
  const versioning = versioningOf(folder, pkg);
  const releaseText = `${gh?.releaseText || ''}${gl?.releaseText || ''}`;
  const ciOnTag = ci.some((c) => c.onTag);
  // a CI job that publishes on push to main or on a schedule builds the release without a tag trigger
  const ciPublishes = ci.some((c) => c.mainPublish || c.schedule);
  const hasRc = names.some((n) => RC_TAG.test(n));
  const changelogFile = CHANGELOG_FILES.find((f) => exists(path.join(folder, f))) || null;
  const pieces = {
    ci: gh ? github.id : gl ? gitlab.id : null,
    ciOnTag,
    versioning,
    changelog: versioning !== 'manual' ? versioning : changelogFile,
    signing: SIGNING.test(releaseText),
    tagger: toolTags(versioning) ? 'tool' : ciPublishes ? 'ci' : 'person',
  };
  const flow = detectedFlow({ hasRc, ciPublishes: ci.some((c) => c.mainPublish), scheduled: ci.some((c) => c.schedule), pieces });
  const findings = findingsOf({ pieces, hasCi: ci.length > 0, ciPublishes, hasRc, releaseText, version: releaseSemver(pkg?.version), newest: newestStableSemver(names) });
  return { flow, pieces, findings };
}

/** A release tool that tags and publishes by itself (no tag-triggered job needed). */
const toolTags = (versioning) => versioning === 'semantic-release' || versioning === 'release-please';

/**
 * The flow by priority: rc-stable > per-merge > train > milestone > manual.
 * @param {{ hasRc: boolean, ciPublishes: boolean, scheduled: boolean, pieces: { versioning: string, ciOnTag: boolean } }} facts
 */
function detectedFlow({ hasRc, ciPublishes, scheduled, pieces }) {
  if (hasRc) return 'rc-stable';
  if (toolTags(pieces.versioning) || ciPublishes) return 'per-merge';
  if (scheduled) return 'train';
  return pieces.ciOnTag ? 'milestone' : 'manual';
}

/**
 * The gaps and risks, each with its suggested change.
 * @param {{ pieces: any, hasCi: boolean, ciPublishes: boolean, hasRc: boolean, releaseText: string, version: string | null, newest: string | null }} facts
 */
function findingsOf({ pieces, hasCi, ciPublishes, hasRc, releaseText, version, newest }) {
  const findings = [];
  if (!pieces.changelog) findings.push(finding('no-changelog'));
  if (!pieces.ciOnTag && !ciPublishes && !toolTags(pieces.versioning)) findings.push(finding('no-tag-build', hasCi ? '' : 'The repository has no CI configuration at all.'));
  if (hasRc && /\bnpm\s+publish\b(?![^\n]*--tag)/.test(releaseText)) findings.push(finding('prerelease-latest'));
  if (version && newest && version !== newest) findings.push(finding('versions-out-of-sync', `package.json says ${version}; the newest stable tag is ${newest}.`));
  return findings;
}

/** The "change flow" issue's title and body (the template itself is appended by the caller). */
function flowSuggestion(flow) {
  return {
    title: `Change the release flow to ${flow}`,
    body: `Switch the project's release process to the ${flow} release flow: apply the ${flow} release-flow template to `
      + 'the pipeline and the release process, keeping the existing jobs that still apply.',
  };
}

module.exports = {
  analyzeReleaseProcess,
  flowSuggestion,
};
