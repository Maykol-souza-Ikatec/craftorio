// #165 task 4: the check that keeps the bundled workflows translatable. For every workflows/*.yaml, as the engine
// loads it (its fragments' steps included), every catalog (packages/shared/i18n/*.json) has, non-empty:
// - each step's name: `display_key`, else workflow_texts.<workflow>_step_<id> (WorkflowInputs.localized's convention);
// - each input's label (label_key, else workflow_texts.<workflow>_<input>_label) and description (help_key, else _desc);
// - each gate choice's `label_key`, and its `help_key` when the choice has a help (a key that is a template is
//   checked without its {% %} parts: its base key);
// - a gate's feedback field with its own label: `label_key`;
// - a gate's `message_key` when it names one.
// The folder inputs (repo_path, project_path, mockup_dir) are left out: no workflow keys them, the project gives them.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const I18n = require('@craftorio/shared/i18n');
const { loadWorkflow } = require('../../engine/workflow');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const CATALOGS = Object.fromEntries(I18n.languages().map((l) => [l, JSON.parse(fs.readFileSync(path.join(ROOT, 'packages', 'shared', 'i18n', `${l}.json`), 'utf8'))]));
const FILES = fs.readdirSync(path.join(ROOT, 'workflows')).filter((f) => /\.ya?ml$/.test(f)).sort();
const FOLDER_INPUTS = new Set(['repo_path', 'project_path', 'mockup_dir']);
const snake = (s) => String(s ?? '').replace(/[^a-z0-9]+/gi, '_').toLowerCase();
const base = (key) => String(key).replace(/\{%[\s\S]*?%\}/g, '').replace(/\{\{[\s\S]*?\}\}/g, '').trim();

// "<what>: <problem>" for each text of the workflow without its key in some catalog
function gaps(file) {
  const name = snake(file.replace(/\.ya?ml$/, ''));
  const wf = loadWorkflow(path.join(ROOT, 'workflows', file));
  const out = [];
  const need = (what, key) => {
    if (!key) return out.push(`${what}: no key`);
    for (const [lang, cat] of Object.entries(CATALOGS)) {
      const text = cat[base(key)];
      if (typeof text !== 'string' || !text.trim()) out.push(`${what}: ${base(key)} missing in ${lang}`);
    }
  };
  for (const s of wf.steps || []) {
    need(`step ${s.id}`, s.display_key || `workflow_texts.${name}_step_${snake(s.id)}`);
    for (const c of s.choices || []) {
      need(`${s.id}.${c.id} label`, c.label_key);
      if (c.help) need(`${s.id}.${c.id} help`, c.help_key);
    }
    if (s.feedback && typeof s.feedback === 'object' && s.feedback.label) need(`${s.id} feedback`, s.feedback.label_key);
    if (s.message_key) need(`${s.id} message`, s.message_key);
  }
  for (const [k, d] of Object.entries(wf.inputs || {})) {
    if (FOLDER_INPUTS.has(k) || !d) continue;
    need(`input ${k} label`, d.label_key || `workflow_texts.${name}_${snake(k)}_label`);
    if (d.description) need(`input ${k} description`, d.help_key || `workflow_texts.${name}_${snake(k)}_desc`);
  }
  return out;
}

test('#165 the check reads every bundled workflow and both catalogs', () => {
  assert.ok(FILES.includes('security.yaml') && FILES.includes('feature.yaml'), FILES.join(', '));
  assert.ok(CATALOGS.en && CATALOGS['pt-BR']);
});

for (const file of FILES) {
  test(`#165 ${file}: every step, input, choice, help, feedback and message has its catalog key in every catalog`, () => {
    assert.deepEqual(gaps(file), []);
  });
}
