// #305: Craftorio's own SDLC documents left the product repository for craftorio-docs
// (eduardogalbiati/craftorio-docs, `intents/`): docs/work/, the public page (site/, scripts/site.js,
// scripts/site-data.js, `npm run site`) and its GitHub Pages workflow (.github/workflows/pages.yml) are gone,
// and README.md points to craftorio-docs and the portal. Acceptance tests written before the change.
// The guard: no tracked file of the product repository names Craftorio's own work items again (a dated item
// folder docs/work/<yyyy-mm-dd>-<slug>/ or its relative link ../work/<yyyy-mm-dd>-..., docs/work/README.md,
// docs/work/CONVENTIONS.md, the page's docs/work/{index,activity,github}.json) nor the removed page. The
// default folder name `docs/work` of OTHER projects (DOCS_FOLDER in engine/work-item.js, the workflows'
// docs_folder default, the skills) stays legitimate: the patterns only match Craftorio's own items.
// Allowlist (each with its reason):
// - test folders and fixtures (`test/`, `fixtures/`): a test names dated items of its own temp repositories,
//   and copies of documents live in test/fixtures (#695); this file names the patterns it looks for;
// - CHANGELOG*.md: released notes are history, never rewritten.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const REMOVED = ['docs/work', 'site', 'scripts/site.js', 'scripts/site-data.js', '.github/workflows/pages.yml'];
const exists = (rel) => fs.existsSync(path.join(root, rel));
const tracked = (...paths) => execFileSync('git', ['ls-files', '-z', '--', ...paths], { cwd: root, maxBuffer: 64 * 1024 * 1024 })
  .toString().split('\0').filter(Boolean);

// a tracked file the guard does not read (see the allowlist above)
const ALLOWED = [/(^|\/)test\//, /(^|\/)fixtures\//, /(^|\/)CHANGELOG[^/]*\.md$/];
// what names Craftorio's own work items or the removed public page
const OWN_ITEMS = [
  /docs\/work\/20\d\d-\d\d-\d\d-/,
  /\.\.\/work\/20\d\d-\d\d-\d\d-/,
  /docs\/work\/(README|CONVENTIONS)\b/,
  /docs\/work\/(index|activity|github)\.json/,
  /scripts\/site(-data)?\.js/,
  /npm run site(?![\w:-])/,
  /\.github\/workflows\/pages\.yml/,
  /(^|[\s(`'"[])site\/(assets\/|index\.html|item\.html)/,
];

test('#305 docs/work/, site/, scripts/site.js, scripts/site-data.js and pages.yml are gone from the repository', () => {
  const left = REMOVED.filter((rel) => exists(rel) || tracked(rel).length > 0);
  assert.deepEqual(left, []);
});

test('#305 README.md points to craftorio-docs (eduardogalbiati/craftorio-docs)', () => {
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  assert.equal(readme.includes('eduardogalbiati/craftorio-docs'), true);
});

test('#305 no package.json script runs the removed scripts/site.js or scripts/site-data.js', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const using = Object.entries(pkg.scripts || {}).filter(([, cmd]) => /scripts\/site(-data)?\.js/.test(String(cmd))).map(([name]) => name);
  assert.deepEqual(using, []);
});

test('#305 guard: no product-repository file names Craftorio\'s own docs/work/ items or the removed public page', () => {
  const hits = [];
  for (const file of tracked()) {
    if (ALLOWED.some((re) => re.test(file)) || !exists(file)) continue;
    const abs = path.join(root, file);
    if (!fs.statSync(abs).isFile()) continue;
    const buf = fs.readFileSync(abs);
    if (buf.includes(0)) continue; // binary
    buf.toString('utf8').split(/\r?\n/).forEach((line, i) => {
      const re = OWN_ITEMS.find((r) => r.test(line));
      if (re) hits.push(`${file}:${i + 1}: ${line.match(re)[0]}`);
    });
  }
  assert.deepEqual(hits, [], 'point to craftorio-docs (eduardogalbiati/craftorio-docs, intents/<item>/) instead');
});
