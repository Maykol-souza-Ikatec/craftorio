// #182 a work item's folder starts with its creation date: docs/work/YYYY-MM-DD-<name>/ (the folder
// name is the item id; each document's front matter `item:` equals it, docs/work/CONVENTIONS.md).
// A repository check over docs/: the six existing items renamed (git mv) with the date of their first
// commit (`git log --diff-filter=A --reverse`), and nothing left pointing to an old name: no path-like
// reference (`work/<old>/`, `../<old>/`, `item=<old>`, `item: <old>`) in docs/**/*.md, README.md,
// AGENTS.md or the changelogs, and the front matter's `depends_on:` / `after:` name dated folders.
// The conventions state the naming rule (`YYYY-MM-DD-<name>`), and write-doc.yaml's item input shows it.
// Prose that names an old item without a path (e.g. "the write-doc flow") is not checked.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const WORK = path.join(ROOT, 'docs', 'work');
const DATED = /^\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9-]*$/;

// the first-commit dates of the six items (git log --diff-filter=A --reverse), fixed by the owner
const RENAMED = {
  'documentation-agent': '2026-10-31-documentation-agent',
  'first-project-onboarding': '2026-10-31-first-project-onboarding',
  'modular-monolith': '2026-11-29-modular-monolith',
  'open-source-release': '2026-10-31-open-source-release',
  'project-mockups': '2026-10-31-project-mockups',
  'write-doc': '2026-10-31-write-doc',
};
const OLD = Object.keys(RENAMED);

const itemFolders = () => fs.readdirSync(WORK, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
const read = (file) => fs.readFileSync(file, 'utf8');
const rel = (file) => path.relative(ROOT, file).split(path.sep).join('/');

function walk(dir, keep, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, keep, out);
    else if (e.isFile() && keep(e.name)) out.push(full);
  }
  return out;
}
const isMd = (name) => name.endsWith('.md');

// the front matter's fields (scalars, and `key:` followed by `  - value` lines as a list); comments dropped
function frontMatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text.replace(/^﻿/, ''));
  const meta = {};
  if (!m) return meta;
  let list = null;
  for (const line of m[1].split(/\r?\n/)) {
    const li = /^\s+-\s+(.*)$/.exec(line);
    if (li && list) { meta[list].push(li[1].replace(/\s+#.*$/, '').trim().replace(/^(["'])(.*)\1$/, '$2')); continue; }
    const at = line.indexOf(':');
    if (at <= 0 || /^\s/.test(line)) continue;
    const key = line.slice(0, at).trim();
    const value = line.slice(at + 1).replace(/\s+#.*$/, '').trim().replace(/^(["'])(.*)\1$/, '$2');
    if (value === '') { meta[key] = []; list = key; } else { meta[key] = value; list = null; }
  }
  return meta;
}

test('#182 every work item folder of docs/work is named YYYY-MM-DD-<name>', () => {
  const undated = itemFolders().filter((name) => !DATED.test(name));
  assert.deepEqual(undated, []);
});

test('#182 the six existing items are renamed with the date of their first commit', () => {
  const folders = itemFolders();
  assert.deepEqual(Object.values(RENAMED).filter((name) => !folders.includes(name)), [], 'dated folders missing');
});

test('#182 the six old undated folders are gone', () => {
  assert.deepEqual(OLD.filter((name) => fs.existsSync(path.join(WORK, name))), []);
});

test('#182 each renamed item keeps its documents (a stage file or a milestone.md)', () => {
  const empty = Object.values(RENAMED).filter((name) => {
    const dir = path.join(WORK, name);
    return !fs.existsSync(dir) || !fs.readdirSync(dir).some((f) => /^(intent|spec|plan|test|deploy|maintain|milestone)\.md$/.test(f));
  });
  assert.deepEqual(empty, []);
});

test('#182 every document of an item has `item:` equal to its folder name', () => {
  const wrong = [];
  for (const folder of itemFolders()) {
    for (const file of walk(path.join(WORK, folder), isMd)) {
      const meta = frontMatter(read(file));
      if ('item' in meta && meta.item !== folder) wrong.push(`${rel(file)}: item: ${meta.item}`);
    }
  }
  assert.deepEqual(wrong, []);
});

test('#182 the front matter\'s depends_on and after name dated item folders that exist', () => {
  const folders = itemFolders();
  const wrong = [];
  for (const folder of folders) {
    for (const file of walk(path.join(WORK, folder), isMd)) {
      const meta = frontMatter(read(file));
      for (const key of ['depends_on', 'after']) {
        if (!(key in meta)) continue;
        const values = Array.isArray(meta[key]) ? meta[key] : String(meta[key]).split(/[,\s]+/).filter(Boolean);
        for (const v of values) if (!DATED.test(v) || !folders.includes(v)) wrong.push(`${rel(file)}: ${key}: ${v}`);
      }
    }
  }
  assert.deepEqual(wrong, []);
});

// a path-like reference to an old item: work/<old>(/|)|#|end), ../<old>/, item=<old>, `item: <old>`
function oldReferences(text) {
  const found = [];
  for (const old of OLD) {
    const name = old.replace(/[-]/g, '\\-');
    const patterns = [
      new RegExp(`work/${name}(?![\\w-])`, 'g'),
      new RegExp(`\\.\\./${name}/`, 'g'),
      new RegExp(`item=${name}(?![\\w-])`, 'g'),
      new RegExp(`^\\s*item:\\s*${name}\\s*(#.*)?$`, 'gm'),
    ];
    for (const re of patterns) for (const m of text.matchAll(re)) found.push(m[0].trim());
  }
  return found;
}

test('#182 no markdown under docs/ links or points to an old item name', () => {
  const hits = [];
  for (const file of walk(path.join(ROOT, 'docs'), isMd)) {
    for (const ref of oldReferences(read(file))) hits.push(`${rel(file)}: ${ref}`);
  }
  assert.deepEqual(hits, []);
});

test('#182 README.md and AGENTS.md point to no old item name', () => {
  const hits = [];
  for (const name of ['README.md', 'AGENTS.md']) {
    const file = path.join(ROOT, name);
    if (!fs.existsSync(file)) continue;
    for (const ref of oldReferences(read(file))) hits.push(`${name}: ${ref}`);
  }
  assert.deepEqual(hits, []);
});

// the changelog's links to docs/work/<item>/ become the reader's item chips (site/assets/reader.js)
test('#182 the changelogs link items by their dated folder', () => {
  const hits = [];
  for (const name of ['CHANGELOG.md', 'CHANGELOG.pt-BR.md']) {
    const file = path.join(ROOT, name);
    if (!fs.existsSync(file)) continue;
    for (const ref of oldReferences(read(file))) hits.push(`${name}: ${ref}`);
  }
  assert.deepEqual(hits, []);
});

test('#182 the conventions state the YYYY-MM-DD-<name> folder rule, in English and in Portuguese', () => {
  for (const name of ['CONVENTIONS.md', 'CONVENTIONS.pt-BR.md']) {
    assert.equal(read(path.join(WORK, name)).includes('YYYY-MM-DD-'), true, `${name} does not state YYYY-MM-DD-`);
  }
});

test('#182 the conventions\' front matter example names a dated item', () => {
  for (const name of ['CONVENTIONS.md', 'CONVENTIONS.pt-BR.md']) {
    const items = [...read(path.join(WORK, name)).matchAll(/^item:\s*(\S+)/gm)].map((m) => m[1]);
    assert.notEqual(items.length, 0, `${name} has no item: example`);
    assert.deepEqual(items.filter((v) => !DATED.test(v)), [], name);
  }
});

test('#182 write-doc.yaml\'s item input names a dated folder', () => {
  const yaml = read(path.join(ROOT, 'workflows', 'write-doc.yaml'));
  const at = yaml.search(/^ {2}item:\s*$/m);
  assert.notEqual(at, -1, 'no item input in write-doc.yaml');
  // the input's block: up to the next input (a two-space key alone on its line)
  const rest = yaml.slice(at + 1);
  const next = rest.search(/\n {2}[a-z_]+:\s*\n/);
  const block = next < 0 ? rest : rest.slice(0, next);
  assert.match(block, /YYYY-MM-DD|\d{4}-\d{2}-\d{2}-[a-z]/);
});
