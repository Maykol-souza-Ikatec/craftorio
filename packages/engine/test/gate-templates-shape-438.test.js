// #438 (acceptance tests, written before the change): the bundled workflows' human gates follow the fixed
// shape. Every `type: human_approval` step of workflows/*.yaml and fragments/*.yaml (read as YAML, found at
// any depth):
//   - has a non-empty `recommend:` ("<option id>: <why>", a template is fine);
//   - a literal recommend (it does not start with a template tag) names one of the gate's options: a
//     choice id, or approve / reject for an Approve / Reject gate;
//   - in a `choices:` list, the option with id `stop` is always the last one;
//   - its `summary` and `message` templates carry no ✖ or ✔ symbols.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const ROOT = path.join(__dirname, '..', '..', '..');
const FOLDERS = ['workflows', 'fragments'];

// every human_approval step: { where: '<file>#<id>', step }. A workflow lists its steps with an `id`; a
// fragment keys them by id (`check_failed: { type: human_approval, … }`).
function gates() {
  const found = [];
  const walk = (node, file, key = null) => {
    if (Array.isArray(node)) { node.forEach((n) => walk(n, file)); return; }
    if (!node || typeof node !== 'object') return;
    const id = node.id || key;
    if (node.type === 'human_approval' && id) found.push({ where: `${file}#${id}`, step: node });
    Object.entries(node).forEach(([k, v]) => walk(v, file, k));
  };
  for (const folder of FOLDERS) {
    for (const name of fs.readdirSync(path.join(ROOT, folder)).filter((f) => f.endsWith('.yaml')).sort()) {
      const text = fs.readFileSync(path.join(ROOT, folder, name), 'utf8');
      for (const doc of yaml.loadAll(text)) walk(doc, `${folder}/${name}`);
    }
  }
  return found;
}

const optionsOf = (step) => (Array.isArray(step.choices) ? step.choices.map((c) => String(c.id)) : ['approve', 'reject']);

test('#438 the bundled workflows and fragments have human gates to check', () => {
  assert.equal(gates().length >= 60, true, `${gates().length} human_approval steps found`);
});

test('#438 every human gate of the bundled workflows and fragments has a recommend:', () => {
  const missing = gates().filter(({ step }) => !String(step.recommend ?? '').trim()).map((g) => g.where);
  assert.deepEqual(missing, []);
});

test('#438 a literal recommend: names one of its gate\'s options (a choice id, or approve / reject)', () => {
  const wrong = gates()
    .map(({ where, step }) => ({ where, recommend: String(step.recommend ?? '').trim(), options: optionsOf(step) }))
    .filter((g) => g.recommend && !g.recommend.startsWith('{'))
    .map((g) => ({ ...g, id: (/^([A-Za-z_][\w-]*)\s*:/.exec(g.recommend) || [])[1] || null }))
    .filter((g) => !g.id || !g.options.includes(g.id))
    .map((g) => `${g.where}: "${g.recommend.slice(0, 60)}" (options: ${g.options.join(', ')})`);
  assert.deepEqual(wrong, []);
});

test('#438 in every choices: list, the stop option is the last one', () => {
  const wrong = gates().filter(({ step }) => Array.isArray(step.choices))
    .map(({ where, step }) => ({ where, ids: step.choices.map((c) => String(c.id)) }))
    .filter((g) => g.ids.includes('stop') && g.ids.indexOf('stop') !== g.ids.length - 1)
    .map((g) => `${g.where}: ${g.ids.join(', ')}`);
  assert.deepEqual(wrong, []);
});

// the option that moves forward first, the corrective one next (the stuck-step gate: Continue, Retry, Stop)
test('#438 in every choices: list with continue and retry, continue comes before retry', () => {
  const wrong = gates().filter(({ step }) => Array.isArray(step.choices))
    .map(({ where, step }) => ({ where, ids: step.choices.map((c) => String(c.id)) }))
    .filter((g) => g.ids.includes('continue') && g.ids.includes('retry') && g.ids.indexOf('retry') < g.ids.indexOf('continue'))
    .map((g) => `${g.where}: ${g.ids.join(', ')}`);
  assert.deepEqual(wrong, []);
});

test('#438 no human gate\'s summary or message carries the ✖ or ✔ symbols', () => {
  const wrong = gates().flatMap(({ where, step }) => ['summary', 'message']
    .filter((field) => /[✖✔]/.test(String(step[field] ?? '')))
    .map((field) => `${where} (${field})`));
  assert.deepEqual(wrong, []);
});
