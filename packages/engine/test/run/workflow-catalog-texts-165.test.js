// #165, after the review: what workflow-catalog-keys-165 does not see. For every workflows/*.yaml, as the engine loads it:
// - a label_key / help_key that is a template names each key it can become (the base and each literal suffix its
//   {{ }} / {% %} parts add), and every such key is in every catalog;
// - the English catalog text of a choice's label_key / help_key and of a feedback's label_key is the YAML's own text
//   when that text is plain (no template): the screens read t(key) in English too, not the YAML;
// - every {placeholder} of a choice's label / help key is in its label_params / help_params, and the catalogs name the
//   same placeholders.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const I18n = require('@craftorio/shared/i18n');
const { loadWorkflow } = require('../../engine/workflow');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const CATALOGS = Object.fromEntries(I18n.languages().map((l) => [l, JSON.parse(fs.readFileSync(path.join(ROOT, 'packages', 'shared', 'i18n', `${l}.json`), 'utf8'))]));
const FILES = fs.readdirSync(path.join(ROOT, 'workflows')).filter((f) => /\.ya?ml$/.test(f)).sort();
const isTemplate = (s) => /\{\{|\{%/.test(String(s ?? ''));
const placeholders = (text) => [...new Set((String(text ?? '').match(/\{([a-zA-Z_]+)\}/g) || []).map((p) => p.slice(1, -1)))].sort();

// every key a (maybe template) key can become: its plain prefix, alone and with each literal suffix
function variants(key) {
  const k = String(key);
  if (!isTemplate(k)) return [k];
  const prefix = k.slice(0, k.search(/\{\{|\{%/));
  const suffixes = new Set(['']);
  // a key suffix starts with '_' ('spec' in `inputs.document == 'spec'` is a comparison, not a suffix)
  for (const m of k.matchAll(/\{\{([\s\S]*?)\}\}/g)) for (const q of m[1].matchAll(/'([^']*)'|"([^"]*)"/g)) if (/^(_\w+)?$/.test(q[1] ?? q[2])) suffixes.add(q[1] ?? q[2]);
  for (const m of k.matchAll(/%\}([^{]*)\{%/g)) suffixes.add(m[1].trim());
  return [...suffixes].map((s) => prefix + s);
}

test('#165 variants: a template key names its base and each suffix', () => {
  assert.deepEqual(variants("engine.issue_review_create{{ '_many' if n > 1 else '' }}").sort(), ['engine.issue_review_create', 'engine.issue_review_create_many']);
  assert.deepEqual(variants('engine.x_help{% if a %}_no_tests{% endif %}').sort(), ['engine.x_help', 'engine.x_help_no_tests']);
  assert.deepEqual(variants("engine.a{{ '_spec' if d == 'spec' else ('_plan' if d == 'plan' else '') }}").sort(), ['engine.a', 'engine.a_plan', 'engine.a_spec']);
  assert.deepEqual(variants('engine.plain'), ['engine.plain']);
});

function texts(file) {
  const wf = loadWorkflow(path.join(ROOT, 'workflows', file));
  const out = [];
  const check = (what, key, own, params) => {
    if (!key) return;
    const names = Object.keys(params || {}).sort();
    for (const k of variants(key)) {
      for (const [lang, cat] of Object.entries(CATALOGS)) {
        if (typeof cat[k] !== 'string' || !cat[k].trim()) { out.push(`${what}: ${k} missing in ${lang}`); continue; }
        const missing = placeholders(cat[k]).filter((p) => !names.includes(p));
        if (missing.length) out.push(`${what}: ${k} (${lang}) names {${missing.join('}, {')}} without its param`);
      }
      if (CATALOGS.en[k] && CATALOGS['pt-BR'][k] && placeholders(CATALOGS.en[k]).join() !== placeholders(CATALOGS['pt-BR'][k]).join()) out.push(`${what}: ${k} has other placeholders in en and pt-BR`);
    }
    if (own && !isTemplate(own) && !isTemplate(key) && typeof CATALOGS.en[key] === 'string' && CATALOGS.en[key] !== String(own)) {
      out.push(`${what}: en ${key} is "${CATALOGS.en[key]}", the YAML says "${own}"`);
    }
  };
  for (const s of wf.steps || []) {
    for (const c of s.choices || []) {
      check(`${s.id}.${c.id} label`, c.label_key, c.label, c.label_params);
      if (c.help) check(`${s.id}.${c.id} help`, c.help_key, c.help, c.help_params);
    }
    if (s.feedback && typeof s.feedback === 'object' && s.feedback.label) check(`${s.id} feedback`, s.feedback.label_key, s.feedback.label, null);
  }
  return out;
}

for (const file of FILES) {
  test(`#165 ${file}: choice and feedback keys (template variants included) match the YAML in English and name their params`, () => {
    assert.deepEqual(texts(file), []);
  });
}
