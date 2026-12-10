// #332 acceptance tests (written before the code): Settings › General › Language gets the document language,
// the language the Documents editor shows a document in (set once; the other language follows unseen). Drawn by
// packages/ui-kit/views/settings/settings-language.js (window.LanguageSettings, as #327 / #329):
// - a "Documents" select (data-testid settings-language-documents, data-language "documents"): English and
//   Português (Brasil), the languages a document is written in; unset, the interface language;
// - a change saves settings.language.documents with the other values (LanguageSettings.patch).
// Run in a vm sandbox with the real Select and Language modules, as renderer-settings-language-327.test.js;
// compared as strings.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const renderer = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const loadI18n = () => require('@craftorio/shared/i18n.js');

function loadView({ settings = {} } = {}) {
  const I18n = loadI18n();
  const sandbox = {
    esc: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]),
    $: () => null,
    state: { settings },
    api: { setSettings: async (p) => p },
    console,
    I18n,
    t: (...a) => I18n.t(...a),
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(read(renderer, 'select.js'), sandbox);
  vm.runInContext(read(__dirname, '..', '..', '..', 'shared', 'language.js'), sandbox);
  vm.runInContext(read(renderer, 'views', 'settings', 'settings-language.js'), sandbox);
  assert.ok(sandbox.LanguageSettings, 'window.LanguageSettings is defined');
  return sandbox;
}

// the options of the select with this data-testid: [{ value, label, selected }] ([] when there is none)
function optionsOf(html, testid) {
  const sel = new RegExp(`<select[^>]*data-testid="${testid}"[^>]*>([\\s\\S]*?)</select>`).exec(html);
  if (!sel) return [];
  return [...sel[1].matchAll(/<option value="([^"]*)"([^>]*)>([^<]*)<\/option>/g)]
    .map((m) => ({ value: m[1], label: m[3], selected: /\bselected\b/.test(m[2]) }));
}
const documentsOptions = (settings, lang = 'en') => {
  const I18n = loadI18n();
  I18n.setLanguage(lang);
  try {
    return optionsOf(loadView({ settings }).LanguageSettings.markup(settings), 'settings-language-documents');
  } finally {
    I18n.setLanguage('en');
  }
};
// the language the selected option resolves to: its own code, or the interface's for "Same as the interface (…)"
const resolved = (opts) => {
  const sel = opts.filter((o) => o.selected);
  if (sel.length !== 1) return `${sel.length} selected`;
  if (sel[0].value !== 'interface') return sel[0].value;
  if (/\(Português \(Brasil\)\)/.test(sel[0].label)) return 'pt-BR';
  if (/\(English\)/.test(sel[0].label)) return 'en';
  return `interface: ${sel[0].label}`;
};

test('#332 the Language group has a Documents select offering English and Português (Brasil)', () => {
  const opts = documentsOptions({});
  assert.notEqual(opts.length, 0, 'no select with data-testid settings-language-documents');
  const langs = opts.filter((o) => o.value !== 'interface');
  assert.deepEqual(langs.map((o) => o.value), ['en', 'pt-BR']);
  assert.deepEqual(langs.map((o) => o.label), ['English', 'Português (Brasil)']);
});

test('#332 Documents: nothing saved, the interface in English, the selected default resolves to English', () => {
  assert.equal(resolved(documentsOptions({})), 'en');
});

test('#332 Documents: nothing saved, the interface saved as pt-BR, the selected default resolves to Português (Brasil)', () => {
  assert.equal(resolved(documentsOptions({ language: { agents: 'interface', issues: 'interface', interface: 'pt-BR' } })), 'pt-BR');
});

test('#332 Documents: nothing saved, the page in pt-BR (the computer\'s language), the default resolves to Português (Brasil)', () => {
  assert.equal(resolved(documentsOptions({}, 'pt-BR')), 'pt-BR');
});

test('#332 Documents: the saved settings.language.documents is selected', () => {
  const opts = documentsOptions({ language: { agents: 'interface', issues: 'en', interface: 'en', documents: 'pt-BR' } });
  assert.deepEqual(opts.filter((o) => o.selected).map((o) => o.value), ['pt-BR']);
});

test('#332 Documents: a change saves settings.language.documents with the other values, and they keep it', () => {
  const { LanguageSettings } = loadView();
  const html = LanguageSettings.markup({});
  const tag = /<select[^>]*data-testid="settings-language-documents"[^>]*>/.exec(html)?.[0] || '';
  assert.match(tag, /data-language="documents"/, `the Documents select: ${tag}`);
  assert.deepEqual(JSON.parse(JSON.stringify(LanguageSettings.patch({ language: { agents: 'es', issues: 'fr' } }, 'documents', 'pt-BR'))),
    { language: { agents: 'es', issues: 'fr', documents: 'pt-BR' } });
  assert.deepEqual(JSON.parse(JSON.stringify(LanguageSettings.patch({ language: { agents: 'interface', issues: 'en', documents: 'pt-BR' } }, 'agents', 'es'))),
    { language: { agents: 'es', issues: 'en', documents: 'pt-BR' } });
});
