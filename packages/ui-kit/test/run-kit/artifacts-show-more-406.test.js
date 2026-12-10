// fronts/build/views/artifacts/artifacts.js (#406): an open run group's "Show N more" button goes
// through t(), so it reads in the app's language (it was a hard-coded English "Show N more").
// The screen runs only inside the Electron renderer, so artFilesHtml is pulled out of the source and
// evaluated in a sandbox (as artifacts-toggle.test.js does), with the real catalog (withI18n) and a
// minimal ArtifactsPanel stub (one category, no filter). Assertions compare strings only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { pageFile } = require('../../../../scripts/source-tree');
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox.js');
const I18n = require('@craftorio/shared/i18n.js');

const PAGE_ROOT = path.join(__dirname, '..', '..', '..', '..');
const artifactsSrc = fs.readFileSync(pageFile(PAGE_ROOT, 'views/artifacts/artifacts.js'), 'utf8');
const renderSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'artifact-render.js'), 'utf8');
const runListSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'run-list.js'), 'utf8');

function extract(name, re, src = artifactsSrc) {
  const m = re.exec(src);
  assert.ok(m, `${name} not found: the source moved`);
  return m[0];
}

function load() {
  const body = [
    "const esc = (s) => String(s ?? '').replace(/[&<>\"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', \"'\": '&#39;' })[c]);",
    extract('ART_KIND', /const ART_KIND = \{[^\n]+\};/, renderSrc),
    extract('artKindIcon', /const artKindIcon = [^\n]+/, renderSrc),
    extract('fmtSize', /function fmtSize\(n\) \{[\s\S]*?\n\}/, renderSrc),
    extract('ART_PAGE', /const ART_PAGE = \d+;/, runListSrc),
    extract('artFileHtml', /function artFileHtml\(f\) \{[\s\S]*?\n\}/),
    extract('artFilesHtml', /function artFilesHtml\(e\) \{[\s\S]*?\n\}/),
  ].join('\n');
  const sandbox = {
    state: { art: { sel: null, filter: null } },
    ArtifactsPanel: {
      newFilter: () => ({ show: 'all', category: null, kind: null }),
      filterFiles: (files) => files,
      filtersHtml: () => '',
      CATEGORIES: [['documents', 'Documents']],
      categoryOf: () => 'documents',
      captionOf: () => '',
    },
  };
  vm.createContext(withI18n(sandbox));
  vm.runInContext(`${body}\nthis.fns = { artFilesHtml, ART_PAGE };`, sandbox);
  return sandbox.fns;
}

const files = (n) => Array.from({ length: n }, (_, i) => ({ name: `f${i}.md`, rel: `f${i}.md`, path: `r1/f${i}.md`, kind: 'markdown', size: 10, exists: true }));
// the "Show N more" button's text, tags stripped
const moreText = (html) => {
  const m = /<button[^>]*data-art-more[^>]*>([\s\S]*?)<\/button>/.exec(html);
  return m ? m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() : null;
};

test.afterEach(() => I18n.setLanguage('en'));

test('artifacts: "Show N more" reads in English with the count of the next page', () => {
  I18n.setLanguage('en');
  const { artFilesHtml } = load();
  const text = moreText(artFilesHtml({ status: 'ready', files: files(12), shown: 5, total: 12 }));
  assert.equal(text, 'Show 7 more');
});

test('artifacts: "Show N more" is translated in Português (Brasil), the count kept', () => {
  I18n.setLanguage('pt-BR');
  const { artFilesHtml } = load();
  const text = moreText(artFilesHtml({ status: 'ready', files: files(12), shown: 5, total: 12 }));
  assert.notEqual(text, null, 'the button is there');
  assert.doesNotMatch(text, /\bShow\b|\bmore\b/, `still English: "${text}"`);
  assert.match(text, /\b7\b/);
});

test('artifacts: in Português (Brasil) a long list shows the next page and how many are left, no English word', () => {
  I18n.setLanguage('pt-BR');
  const { artFilesHtml, ART_PAGE } = load();
  const total = ART_PAGE * 2 + 10;
  const text = moreText(artFilesHtml({ status: 'ready', files: files(total), shown: 10, total }));
  assert.notEqual(text, null, 'the button is there');
  assert.doesNotMatch(text, /\bShow\b|\bmore\b/, `still English: "${text}"`);
  assert.match(text, new RegExp(`\\b${ART_PAGE}\\b`), 'the next page size');
  assert.match(text, new RegExp(`faltam ${total - 10}`), 'the files left (artifacts.left_left)');
});
