// @ts-check
// Release notes (#224): the changelog section a release run writes after its version step, from what
// merged since the product's last tag. Pure: packages/engine/domains/releases/releases.js reads the
// changesets and the merged issues (sinceLastRelease) and writes the files (writeReleaseNotes).
// - `parseChangeset(file, text)`: a .changeset/*.md file → its packages and bump levels (front matter),
//   its user-facing text and its issues (`<slug>-<n>.md`, or a `#n` in its text);
// - `draftNotes({ version, date, issues, changesets, language, previous })`: the section in the existing
//   style: `## [x.y.z] - YYYY-MM-DD`, a one-line summary, then Added / Changed / Fixed (pt-BR: Adicionado /
//   Alterado / Corrigido). A changeset's line goes under Added (major, minor) or Fixed (patch) with its
//   `#n`; a merged issue with no changeset is listed under Changed from its title; an issue is listed once;
// - `insertSection(changelog, section)`: the section as the newest release (after the front matter, the
//   title and the intro); a section of the same version (`## [1.2.0]` or Changesets' `## 1.2.0`) is replaced;
// - `changelogLanguage(file)`: `CHANGELOG.pt-BR.md` → pt-BR, any other file → en.
// The draft is deterministic (no model): the items keep the changesets' and the titles' English wording in
// every file; only the headings and the summary line are translated.

'use strict';

const { escapeRegExp } = require('../../engine/source-text');
const { issuesOf } = require('@craftorio/shared/city-release');

const HEADINGS = {
  en: { added: 'Added', changed: 'Changed', fixed: 'Fixed' },
  'pt-BR': { added: 'Adicionado', changed: 'Alterado', fixed: 'Corrigido' },
};
const LEVELS = ['patch', 'minor', 'major'];

// "1 item" / "3 items" since the last tag, in the file's language
function summaryLine(language, count, previous) {
  if (language === 'pt-BR') {
    const items = count === 1 ? '1 item' : `${count} itens`;
    return previous ? `> ${items} desde ${previous}.` : `> ${items} nesta release.`;
  }
  const items = count === 1 ? '1 item' : `${count} items`;
  return previous ? `> ${items} since ${previous}.` : `> ${items} in this release.`;
}

/**
 * A changeset file → { names: package names, level: the highest bump, body: its text, issues: number[] }.
 * `packages`: the product's package names: the level is the highest of those (a changeset that names none of
 * them, or no `packages`, counts every package).
 * @param {string} file the file's path or name
 * @param {string} text its whole text, front matter included
 * @param {string[]} [packages]
 */
function parseChangeset(file, text, packages = []) {
  const source = String(text || '');
  const match = /^---\r?\n([\s\S]*?)\r?\n?---[^\n]*\n?/.exec(source);
  const front = match?.[1] || '';
  const pairs = [...front.matchAll(/^\s*(['"]?)([^'":\s]+)\1[ \t]*:[ \t]*(\w+)?/gm)];
  const own = pairs.filter((m) => packages.includes(m[2]));
  const level = (own.length ? own : pairs).map((m) => LEVELS.indexOf(String(m[3] || '').toLowerCase())).reduce((a, b) => Math.max(a, b), -1);
  const number = /-(\d+)\.md$/.exec(String(file || ''));
  const issues = [...new Set([...(number ? [Number(number[1])] : []), ...issuesOf(source)])];
  return { names: pairs.map((m) => m[2]), level: LEVELS[level] || 'patch', body: source.slice(match ? match[0].length : 0).trim(), issues };
}

// One item line: the text on one line, its issues as `(#n)` unless it already names them
function itemLine(text, issues) {
  const line = String(text).replace(/\s+/g, ' ').trim().replace(/\.$/, '');
  const missing = issues.filter((n) => !new RegExp(`#${n}\\b`).test(line));
  return `- ${line}${missing.length ? ` (${missing.map((n) => `#${n}`).join(', ')})` : ''}.`;
}

/**
 * The changelog section of a release (Markdown, ends with a newline).
 * @param {{ version: string, date: string, issues?: { number: number, title?: string }[],
 *   changesets?: { file: string, text: string }[], language?: string, previous?: string, packages?: string[] }} o
 *   `packages`: the product's package names (a changeset's bump level is the one of the product's packages)
 */
function draftNotes({ version, date, issues = [], changesets = [], language = 'en', previous = '', packages = [] }) {
  const words = HEADINGS[language] || HEADINGS.en;
  /** @type {{ added: string[], changed: string[], fixed: string[] }} */
  const groups = { added: [], changed: [], fixed: [] };
  const listed = new Set();
  for (const c of changesets || []) {
    const parsed = parseChangeset(c.file, c.text, packages);
    if (!parsed.body) continue;
    const first = parsed.body.split(/\r?\n\s*\r?\n/)[0];
    groups[parsed.level === 'patch' ? 'fixed' : 'added'].push(itemLine(first, parsed.issues));
    for (const n of parsed.issues) listed.add(n);
  }
  // issues with no changeset, one item per title (a commit that closes two issues gives one item)
  /** @type {Map<string, number[]>} */
  const byTitle = new Map();
  for (const i of issues || []) {
    const n = Number(i?.number);
    if (!n || listed.has(n)) continue;
    listed.add(n);
    const title = String(i.title || '').trim() || `#${n}`;
    byTitle.set(title, [...(byTitle.get(title) || []), n]);
  }
  for (const [title, numbers] of byTitle) groups.changed.push(itemLine(title, numbers));
  const count = groups.added.length + groups.changed.length + groups.fixed.length;
  const out = [`## [${version}] - ${date}`, '', summaryLine(language, count, previous), ''];
  for (const key of ['added', 'changed', 'fixed']) {
    if (!groups[key].length) continue;
    out.push(`### ${words[key]}`, ...groups[key], '');
  }
  return `${out.join('\n').trimEnd()}\n`;
}

/**
 * The changelog with `section` as its newest release; the same version's section is replaced.
 * @param {string} changelog the file's text ('' for a new file)
 * @param {string} section a draftNotes section
 */
function insertSection(changelog, section) {
  const text = String(changelog || '');
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const body = String(section).trim().split(/\r?\n/);
  const version = /^## \[?([^\]\s]+)\]?/.exec(body[0])?.[1] || '';
  const heading = (l) => /^## /.test(l);
  const same = version ? lines.findIndex((l) => new RegExp(`^## \\[?${escapeRegExp(version)}\\]?(\\s|$)`).test(l)) : -1;
  let at = same >= 0 ? same : lines.findIndex(heading);
  let end = at;
  if (same >= 0) {
    end = lines.findIndex((l, i) => i > same && heading(l));
    if (end < 0) end = lines.length;
  }
  if (at < 0) {
    // no release yet: after the title and the intro
    while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
    if (lines.length) lines.push('');
    at = lines.length;
    end = at;
  }
  const rest = lines.slice(end);
  const block = rest.length && rest.some((l) => l.trim()) ? [...body, ''] : body;
  const out = [...lines.slice(0, at), ...block, ...rest];
  return `${out.join(eol).trimEnd()}${eol}`;
}

/** The language of a changelog file: `<name>.pt-BR.md` → pt-BR, anything else → en. */
const changelogLanguage = (file) => (/\.pt-BR\.md$/i.test(String(file || '')) ? 'pt-BR' : 'en');

module.exports = {
  changelogLanguage,
  draftNotes,
  insertSection,
  parseChangeset,
};
