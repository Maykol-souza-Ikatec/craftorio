// Release version (#436): naming the next release, pure (no DOM, no files, no model call). Loads in
// node (require) and in the renderer (<script>, window.ReleaseVersion), like roadmap-model.js.
//   suggestVersion({ last, issues, commits, changesets })   the next version from the last shipped one and the
//     intent of what it ships (#280, semantic-release's rules): an issue's type (#277, issue-types.js issueTypeOf:
//     `type:<t>`, a native type, the legacy bug / enhancement labels) and each commit's Conventional Commit prefix
//     (#279, commits: [{ sha, subject, body }]): breaking (the `breaking` label, `type!:`, a `BREAKING CHANGE:`
//     footer) a major, feat a minor, fix / perf a patch, the other types no bump on their own (bump 'none',
//     version ''); an issue with no type a patch, as before the types (alone or next to typed ones); a commit
//     with no known prefix says nothing; nothing at all a patch. A commit's issues: its `issues` (the engine's
//     closingCommits) or the `#n` of its subject. Changesets ([{ file, text }], front matter `"pkg": minor`,
//     their issue from `.changeset/<slug>-<n>.md` or a `#n` in the text) win when there are some;
//     `mismatch: { changesets, types }` when the types say otherwise.
//     A leading "v" kept; '1.0.0' when nothing shipped; '' when the last name is not a version.
//     → { version, bump, counts, mismatch, reason: { key, values: { since, counts, issues, commits, ... } } }
//     reason.values.issues: the issues that decided the bump; .commits: the deciding commits with no issue
//   reasonText(reason)                 that reason in the interface language ("Minor: 6 enhancements… decided by #21")
//   isBreaking(label)                  a `breaking` / `breaking change` / `breaking-change` label (a name or { name })
//   recentReleases(releases, n = 3)    the last n shipped releases of releases:list, newest first (not another product's, #46)
//   releaseIssues(stages, at, since)   the issues of a cut line after stage `at`: the ones done since the
//     last release (`since`, releases:list's next.issues) and the ones planned up to the cut
//   tagName(name)                      a release name as a git tag ("Sprint 12: beta" → "Sprint-12-beta")
//   tagPrefixOf(tags)                  #314: the prefix of the repository's release tags (names, newest first): the
//     newest semver tag's ("v" for v0.2.0, "" for 1.5.0, "name@" for name@1.0.0), null when none is a semver
//   releaseTag(name, prefix)           #314: the tag a release named `name` gets: a semver typed with or without
//     the prefix (or a leading v) takes it; a name that is not a semver, or no prefix known (null), as typed
(function (root) {
  const node = typeof module === 'object' && module.exports;
  const t = (...a) => (node ? require('./i18n') : root.I18n)?.t(...a) ?? a[0];
  // the form packages/engine/domains/releases/releases.js accepts (SEMVER there), with a two-part "v1.4" too
  const VERSION = /^([vV]?)(\d+)\.(\d+)(?:\.(\d+))?$/;
  const types = () => (node ? require('./issue-types') : root.IssueTypes);
  const KINDS = ['breaking', 'enhancement', 'bug', 'performance', 'documentation'];
  // #288: the rule lives in issue-types.js (isBreakingLabel), shared with the Backlog and the runs
  const isBreaking = (label) => types().isBreakingLabel(label);
  // an issue's type → the count it adds to (the legacy label names, so the counts read as before #280)
  const KIND_OF_TYPE = { docs: 'documentation', feat: 'enhancement', fix: 'bug', perf: 'performance' };
  // semantic-release's rules: the other types (docs, test, chore, ci, refactor, style, build, revert) bump nothing
  const LEVEL_OF_TYPE = { feat: 'minor', fix: 'patch', perf: 'patch' };
  const RANK = { none: 0, patch: 1, minor: 2, major: 3 };
  // a Conventional Commit header `type(scope)!: subject` and its BREAKING CHANGE footer (the engine's
  // engine/conventional-commits.js parses the whole message; this module stays pure and loads in the renderer)
  const COMMIT_HEADER = /^(\w+)(?:\([^()]*\))?(!)?:\s*\S/;
  const BREAKING_FOOTER = /^BREAKING[ -]CHANGE:\s/m;
  // a changeset's front matter line `"@scope/pkg": minor`
  const CHANGESET_LEVEL = /^\s*["']?[^"'\n:]+["']?\s*:\s*(major|minor|patch)\s*$/gm;
  // #314: a semver (the engine's semver.js SEMVER) and a release tag: a prefix (none, or one that ends in neither
  // a digit nor a dot, so v01.2.3 is no tag of prefix "v0") and a semver
  const SEMVER_TEXT = '(?:0|[1-9]\\d*)\\.(?:0|[1-9]\\d*)\\.(?:0|[1-9]\\d*)(?:-[0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*)?(?:\\+[0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*)?';
  const SEMVER = new RegExp(`^${SEMVER_TEXT}$`);
  const RELEASE_TAG = new RegExp(`^((?:.*?[^0-9.])?)${SEMVER_TEXT}$`);
  const REASONS = {
    changesets: 'release_version.reason_changesets',
    first: 'release_version.reason_first',
    major: 'release_version.reason_major',
    minor: 'release_version.reason_minor',
    none: 'release_version.reason_none',
    notVersion: 'release_version.reason_not_a_version',
    patch: 'release_version.reason_patch',
  };
  const COUNT_KEYS = {
    breaking: 'release_version.count_breaking',
    bug: 'release_version.count_bug',
    documentation: 'release_version.count_documentation',
    enhancement: 'release_version.count_enhancement',
    performance: 'release_version.count_performance',
  };
  const LEVEL_KEYS = {
    major: 'release_version.level_major',
    minor: 'release_version.level_minor',
    none: 'release_version.level_none',
    patch: 'release_version.level_patch',
  };
  // the `#n` of a text (city-release.js's rule)
  const issuesOf = (text) => [...(node ? require('./city-release') : root.CityRelease).issuesOf(text)];
  // a commit's issues: those it closes and the `#n` its subject names (`feat: x (#41)` without a Closes footer)
  const commitIssues = (c) => [...new Set([...(Array.isArray(c?.issues) ? c.issues.map(Number) : []), ...issuesOf(c?.subject)])];
  // a changeset's issues: `.changeset/<slug>-<n>.md` (the repository's convention) and the `#n` of its text
  const changesetIssues = (c) => [...new Set([...(/-(\d+)\.md$/.exec(String(c?.file || '')) || []).slice(1).map(Number), ...issuesOf(c?.text)])];
  const highest = (levels) => levels.reduce((a, l) => (RANK[l] > RANK[a] ? l : a), 'none');

  // an issue's level: major (breaking label), its type's, or a patch when it has no type (as before the types)
  function issueLevel(issue) {
    if ((issue?.labels || []).some(isBreaking)) return 'major';
    const type = types().issueTypeOf(issue);
    return type ? LEVEL_OF_TYPE[type] || 'none' : 'patch';
  }

  // a commit's level, or null when its subject has no known Conventional Commit type
  function commitLevel(commit) {
    const m = COMMIT_HEADER.exec(String(commit?.subject || '').trim());
    const breaking = BREAKING_FOOTER.test(String(commit?.body || ''));
    if (!m || !types().ISSUE_TYPES.includes(m[1].toLowerCase())) return breaking ? 'major' : null;
    return m[2] || breaking ? 'major' : LEVEL_OF_TYPE[m[1].toLowerCase()] || 'none';
  }

  // a changeset's level: the highest of its front matter, null when it names none
  function changesetLevel(changeset) {
    const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(String(changeset?.text || ''))?.[1] || '';
    const level = highest([...front.matchAll(CHANGESET_LEVEL)].map((m) => m[1]));
    return level === 'none' ? null : level;
  }

  function countsOf(issues) {
    const counts = { breaking: 0, enhancement: 0, bug: 0, performance: 0, documentation: 0 };
    for (const i of issues || []) {
      const kinds = new Set([KIND_OF_TYPE[types().issueTypeOf(i)]]);
      for (const l of i?.labels || []) {
        if (isBreaking(l)) kinds.add('breaking');
        else if (String(l?.name ?? l ?? '').trim().toLowerCase() === 'documentation') kinds.add('documentation');
      }
      for (const kind of kinds) if (kind) counts[kind] += 1;
    }
    return counts;
  }

  function suggestVersion({ last, issues, commits, changesets } = {}) {
    const counts = countsOf(issues);
    const name = String(last ?? '').trim();
    if (!name) return { version: '1.0.0', bump: 'first', counts, mismatch: null, reason: { key: REASONS.first, values: {} } };
    const m = VERSION.exec(name);
    if (!m) return { version: '', bump: null, counts, mismatch: null, reason: { key: REASONS.notVersion, values: { last: name } } };
    const typedIssues = (issues || []).map((i) => ({ number: i?.number, level: issueLevel(i) }));
    const typedCommits = (commits || []).map((c) => ({ issues: commitIssues(c), level: commitLevel(c) })).filter((c) => c.level);
    const typed = typedIssues.length + typedCommits.length > 0;
    // nothing at all (no issue, no typed commit): a patch, as before the types
    const fromTypes = typed ? highest([...typedIssues, ...typedCommits].map((x) => x.level)) : 'patch';
    const sets = (changesets || []).map((c) => ({ issues: changesetIssues(c), level: changesetLevel(c) })).filter((c) => c.level);
    const bump = sets.length ? highest(sets.map((c) => c.level)) : fromTypes;
    const mismatch = sets.length && typed && fromTypes !== bump ? { changesets: bump, types: fromTypes } : null;
    // who decided: the issues (and the commits with no issue) at the winning level
    const decided = sets.length ? sets : [...typedIssues.map((i) => ({ issues: [i.number], level: i.level })), ...typedCommits];
    const atBump = decided.filter((x) => x.level === bump && bump !== 'none');
    const decidedIssues = [...new Set(atBump.flatMap((x) => x.issues).filter((n) => Number.isFinite(Number(n))).map(Number))];
    const decidedCommits = sets.length ? 0 : atBump.filter((x) => !x.issues.length).length;
    const values = { since: name, counts, issues: decidedIssues, commits: decidedCommits, mismatch };
    const reason = { key: sets.length ? REASONS.changesets : REASONS[bump], values: sets.length ? { ...values, bump, count: sets.length } : values };
    if (bump === 'none') return { version: '', bump, counts, mismatch, reason };
    const [major, minor, patch] = [+m[2], +m[3], m[4] == null ? null : +m[4]];
    const parts = bump === 'major' ? [major + 1, 0, 0] : bump === 'minor' ? [major, minor + 1, 0] : [major, minor, (patch || 0) + 1];
    // a two-part name stays two-part unless a patch needs the third
    const version = `${m[1]}${patch == null && bump !== 'patch' ? parts.slice(0, 2).join('.') : parts.join('.')}`;
    return { version, bump, counts, mismatch, reason };
  }

  function reasonText(reason) {
    if (!reason?.key) return '';
    const v = reason.values || {};
    const counts = v.counts || {};
    const and = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} ${t('release_version.and')} ${list.at(-1)}` : list[0] || '');
    const what = and(KINDS.filter((k) => counts[k]).map((k) => t(COUNT_KEYS[k], { count: counts[k] }))) || t('release_version.no_labelled_issue');
    const by = [...(v.issues || []).map((n) => `#${n}`), ...(v.commits ? [t('release_version.count_commit', { count: v.commits })] : [])];
    const level = (l) => (LEVEL_KEYS[l] ? t(LEVEL_KEYS[l]) : l);
    const text = t(reason.key, { ...v, what, level: level(v.bump) });
    // the sentence ends with "(decided by …)." or its own full stop
    const said = by.length ? `${text} ${t('release_version.decided_by', { list: and(by) })}` : text.replace(/([^.])$/, '$1.');
    const mismatch = v.mismatch ? ` ${t('release_version.mismatch', { types: level(v.mismatch.types), changesets: level(v.mismatch.changesets) })}` : '';
    return `${said}${mismatch}`;
  }

  function recentReleases(releases, n = 3) {
    return (Array.isArray(releases) ? releases : [])
      .filter((r) => r && !r.product && (!r.status || r.status === 'shipped'))
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
      .slice(0, n);
  }

  function releaseIssues(stages, at, since = []) {
    const list = stages || [];
    let from = 0;
    for (let k = at - 1; k >= 0; k--) if (list[k]?.release) { from = k + 1; break; }
    // a cut line still waiting before this one holds what is done since the last release
    const held = from > 0 && list[from - 1].release.status !== 'shipped';
    const planned = list.slice(from, at + 1).filter((s) => !s.disabled).flatMap((s) => s.items || [])
      .filter((x) => x.status !== 'skipped').flatMap((x) => (x.issues?.length ? x.issues : x.number ? [x] : []));
    const seen = new Set();
    return [...(held ? [] : since || []), ...planned].filter((i) => i && !seen.has(i.number) && seen.add(i.number));
  }

  // A release name as a git tag: spaces become dashes, what a ref cannot hold goes ("Sprint 12: beta" → "Sprint-12-beta").
  function tagName(name) {
    return String(name || '').trim().replace(/\s+/g, '-').replace(/[~^:?*[\]\\\x00-\x1f\x7f]/g, '').replace(/\.{2,}/g, '.')
      .replace(/@\{/g, '').replace(/\/{2,}/g, '/').replace(/^[-./]+|[./]+$/g, '').replace(/\.lock$/i, '');
  }

  // #314: the prefix of the newest semver tag (tags: names, newest first), or null when none is a semver
  function tagPrefixOf(tags) {
    for (const tag of tags || []) {
      const m = RELEASE_TAG.exec(String(tag || '').trim());
      if (m) return m[1];
    }
    return null;
  }

  // #314: the tag of a release named `name` in a repository whose release tags start with `prefix` (null: unknown)
  function releaseTag(name, prefix = null) {
    const asked = String(name || '').trim();
    if (prefix == null) return tagName(asked);
    const rest = prefix && asked.startsWith(prefix) ? asked.slice(prefix.length) : asked.replace(/^v(?=\d)/i, '');
    return tagName(SEMVER.test(rest) ? `${prefix}${rest}` : asked);
  }

  const api = {
    isBreaking,
    reasonText,
    recentReleases,
    releaseIssues,
    releaseTag,
    suggestVersion,
    tagName,
    tagPrefixOf,
  };
  if (node) module.exports = api;
  else root.ReleaseVersion = api;
})(typeof window !== 'undefined' ? window : globalThis);
