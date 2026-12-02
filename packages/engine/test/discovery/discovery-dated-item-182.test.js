// #182 a Discovery card's work item is dated (packages/engine/domains/discovery/discovery.js,
// renderAutomationInputs, #648): `{{ card.item }}`, the write-doc run's item, is the docs/work/ folder
// named `YYYY-MM-DD-<name>`: the creation day (today, in the machine's local time zone) in front of the
// name from the card's title, as the Documents screen names a new item. Acceptance test written before
// the code; the module is required inside each test.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { layout } = require('../../domains/workspace/workspace');

const load = () => require('../../domains/discovery/discovery');
const P = 'p1';

function tmp(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'discovery-dated-182-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return layout(root).discovery;
}
// today's calendar day where the machine is, YYYY-MM-DD (a literal formatter)
const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

test('#182 card.item is the dated work item: today (local) and the name from the card\'s title', (t) => {
  const dir = tmp(t);
  const d = load();
  const card = d.createCard(dir, P, { title: 'Exportação de runs em CSV', text: 'x' });
  const before = localDay();
  const item = d.renderAutomationInputs(dir, P, card.id, { item: '{{ card.item }}' }).item;
  const after = localDay();
  assert.equal([`${before}-exportacao-de-runs-em-csv`, `${after}-exportacao-de-runs-em-csv`].includes(item), true, `item ${item}`);
});

test('#182 a card without a usable title still gets a dated item (card-<id>)', (t) => {
  const dir = tmp(t);
  const d = load();
  const bare = d.createCard(dir, P, { title: '!!!', text: 'x' });
  const before = localDay();
  const item = d.renderAutomationInputs(dir, P, bare.id, { item: '{{ card.item }}' }).item;
  const after = localDay();
  assert.equal([`${before}-card-${bare.id}`, `${after}-card-${bare.id}`].includes(item), true, `item ${item}`);
});
