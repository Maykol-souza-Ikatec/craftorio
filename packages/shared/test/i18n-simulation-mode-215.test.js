// #215 acceptance tests (written before the code): the texts that said "Developer mode" meaning
// simulation now say "Simulation mode" (pt-BR "Modo simulação"); the new Developer mode (the lab screens)
// has its own texts. Seam: the catalogs packages/shared/i18n/en.json and pt-BR.json (key names are the
// developer's; the tests read the values).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const catalog = (lang) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'i18n', `${lang}.json`), 'utf8'));
const strings = (cat) => Object.entries(cat).filter(([, v]) => typeof v === 'string');

// a text naming developer mode in the sense of simulation (simulated runs, previews, nothing called)
const EN_DEV = /developer\b.{0,20}\bmode/i;
const EN_SIM = /simulat|preview|no CLI|no model|nothing (is|was) (filed|run)/i;
const PT_DEV = /modo (de )?desenvolvedor|desenvolvedor ou simulado/i;
const PT_SIM = /simula|prévia|nenhuma CLI|nenhum modelo|nada (é|foi) (registrado|executado)/i;

test('#215 en: no text calls the simulation "Developer mode"', () => {
  const bad = strings(catalog('en')).filter(([, v]) => EN_DEV.test(v) && EN_SIM.test(v)).map(([k]) => k);
  assert.deepEqual(bad, []);
});

test('#215 pt-BR: no text calls the simulation "Modo desenvolvedor"', () => {
  const bad = strings(catalog('pt-BR')).filter(([, v]) => PT_DEV.test(v) && PT_SIM.test(v)).map(([k]) => k);
  assert.deepEqual(bad, []);
});

test('#215 the Write & Review and Arena screens point to Simulation mode, not Developer mode, for their simulation', () => {
  for (const [lang, re] of [['en', /developer mode/i], ['pt-BR', /modo (de )?desenvolvedor/i]]) {
    const bad = strings(catalog(lang)).filter(([k, v]) => /^(duo|arena)\./.test(k) && re.test(v)).map(([k]) => k);
    assert.deepEqual(bad, [], lang);
  }
});

test('#215 the texts that named the simulation "developer mode" now name Simulation mode / Modo simulação', () => {
  const en = catalog('en');
  const pt = catalog('pt-BR');
  // the keys whose English said "Developer mode" and spoke of simulation before #215 (when they still exist)
  const was = ['backlog.developer_mode_the_run_is_simulated', 'releases.developer_mode_the_run_is_simulated'];
  for (const k of was.filter((key) => key in en)) {
    assert.match(en[k], /simulation mode/i, `en ${k}`);
    assert.match(pt[k], /modo simulação/i, `pt-BR ${k}`);
  }
});

test('#215 Settings has the two switch labels: "Simulation mode" / "Modo simulação" and "Developer mode" / "Modo desenvolvedor"', () => {
  const en = catalog('en');
  const pt = catalog('pt-BR');
  const keyOf = (re) => Object.keys(en).find((k) => k.startsWith('settings.') && typeof en[k] === 'string' && re.test(en[k]));
  const sim = keyOf(/^Simulation mode$/);
  const dev = keyOf(/^Developer mode$/);
  assert.ok(sim, 'a settings.* text "Simulation mode" in en.json');
  assert.ok(dev, 'a settings.* text "Developer mode" in en.json');
  assert.match(String(pt[sim]), /^Modo simulação$/);
  assert.match(String(pt[dev]), /^Modo desenvolvedor$/);
});
