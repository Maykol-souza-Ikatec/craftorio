// #420 review round 1: at plan sign-off the repository's language (.craftorio/project.yaml `language`, the project's
// manifest.language) wins over the person's choices, and the language toggle is locked with its reason. The shared
// helpers: Language.repositoryCode (packages/shared/language.js) and the manifest's refusal of unsupported tags.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const FILE = path.join(__dirname, '..', '..', 'views', 'docs', 'docs-signoff.js');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function load(lang) {
  const i18n = require('@craftorio/shared/i18n');
  i18n.setLanguage(lang);
  const sandbox = {
    esc,
    t: (...a) => i18n.t(...a),
    I18n: i18n,
    DocModel: require('@craftorio/shared/doc-model'),
    RoadmapModel: require('@craftorio/shared/roadmap-model'),
    console,
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(FILE, 'utf8'), sandbox, { filename: FILE });
  return sandbox.DocsSignoff;
}

test.afterEach(() => require('@craftorio/shared/i18n').setLanguage('en'));

const ISSUES = [{ titles: { en: 'Summary calculations', 'pt-BR': 'Contas do resumo' }, labels: ['enhancement'] }];
const base = (over) => ({ issues: ISSUES, language: 'en', epic: { isNew: true, title: 'x' }, stage: 'new', roadmap: { state: 'planned', stages: [] }, ...over });

test('#420 defaultLanguage: the repository language wins over the setting and the interface', () => {
  const S = load('pt-BR');
  const settings = { language: { issues: 'pt-BR' } };
  assert.equal(S.defaultLanguage('pt-BR', settings, 'en'), 'en');
  assert.equal(S.defaultLanguage('pt-BR', null, 'EN'), 'en');
  assert.equal(S.defaultLanguage('en', { language: { issues: 'en' } }, 'pt-BR'), 'pt-BR');
  assert.equal(S.defaultLanguage('en', null, 'pt'), 'pt-BR');
  // no repository language: #376's behaviour
  assert.equal(S.defaultLanguage('pt-BR', null, null), 'pt-BR');
  assert.equal(S.defaultLanguage('pt-BR', { language: { issues: 'en' } }, undefined), 'en');
});

test('#420 preview: the toggle is locked with the reason when the repository sets the language', () => {
  const S = load('pt-BR');
  const locked = S.preview(base({ repoLang: 'en' }));
  assert.ok(locked.languages.every((l) => l.disabled === true));
  assert.match(locked.languageNote, /\.craftorio\/project\.yaml/);
  const free = S.preview(base({}));
  assert.ok(free.languages.every((l) => !l.disabled));
  assert.equal(free.languageNote, '');
});

// review round 1: a third language (the plan's issues only have en and pt-BR titles): English, locked
test('#420 a repository in a third language (es) chooses English and locks the toggle', () => {
  const S = load('pt-BR');
  assert.equal(S.defaultLanguage('pt-BR', { language: { issues: 'pt-BR' } }, 'es'), 'en');
  const v = S.preview(base({ repoLang: 'es' }));
  assert.equal(v.languages.every((l) => l.disabled === true), true);
  assert.equal(v.languageNote.length > 0, true);
});

test('#420 the page renders the locked toggle and its note', () => {
  const S = load('en');
  const v = S.preview(base({ repoLang: 'en' }));
  assert.equal(v.languages.length, 2);
  assert.ok(v.languageNote.length > 0);
});

test('#420 Language.repositoryCode: by primary subtag, any case, null for a language Craftorio does not write in', () => {
  const Language = require('@craftorio/shared/language');
  assert.equal(Language.repositoryCode('en'), 'en');
  assert.equal(Language.repositoryCode('EN'), 'en');
  assert.equal(Language.repositoryCode('en-US'), 'en');
  assert.equal(Language.repositoryCode('pt-br'), 'pt-BR');
  assert.equal(Language.repositoryCode('pt-PT'), 'pt-BR');
  assert.equal(Language.repositoryCode('ru'), null);
  assert.equal(Language.repositoryCode(''), null);
});

test('#420 parseManifest: an upper-case tag is accepted, an unsupported language is an error', () => {
  const { parseManifest } = require('@craftorio/engine/domains/project/project-manifest');
  const upper = parseManifest('language: EN\n');
  assert.equal(upper.language, 'EN');
  assert.ok(!upper.errors.some((e) => /language/.test(e)));
  const ru = parseManifest('language: ru\n');
  assert.equal(ru.language, null);
  assert.ok(ru.errors.some((e) => /language ru/.test(e)));
});

test('#420 repositoryLanguage: ignores an unsupported language in the checkout', () => {
  const { repositoryLanguage } = require('@craftorio/engine/engine/repository-language');
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'repo-lang-420-'));
  try {
    fs.mkdirSync(path.join(dir, '.craftorio'));
    fs.writeFileSync(path.join(dir, '.craftorio', 'project.yaml'), 'language: ru\n');
    assert.equal(repositoryLanguage(dir), null);
    fs.writeFileSync(path.join(dir, '.craftorio', 'project.yaml'), 'language: PT-BR\n');
    assert.equal(repositoryLanguage(dir), 'PT-BR');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
