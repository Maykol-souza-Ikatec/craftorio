// #121 acceptance, written before the code: with the interface (and the agents) in Português (Brasil) a
// Product Owner plan still says "Speed-leaning". #110 fixed the simulated plan (mockAnswer, the drawer's
// "Planned for" badge); a plan a model writes still copies the English name the prompt quotes: the plan
// prompt asks it to start the summary with ("Planned for Speed-leaning"), packages/shared/po-calibration.js
// promptSection / costPromptSection. Seam: those exported prompt sections, given the language the agents
// write in (second / third argument, like nameOf's `lang`): the quoted step name follows the catalog
// (po.calibration_2), the rest of the prompt stays English (AGENTS.md). English is checked as a guard.
const test = require('node:test');
const assert = require('node:assert/strict');
const I18n = require('@craftorio/shared/i18n');
const PoCalibration = require('@craftorio/shared/po-calibration');

test.afterEach(() => I18n.setLanguage('en'));

// the line that tells the model how to start the plan's summary
const summaryLine = (section) => String(section).split('\n').find((l) => /Start the summary/.test(l)) || '';

test('#121 pt-BR: the plan prompt does not ask the summary to say "Planned for Speed-leaning"', () => {
  I18n.setLanguage('pt-BR');
  const line = summaryLine(PoCalibration.promptSection(2, 'pt-BR'));
  assert.notEqual(line, '', 'the prompt still says how to start the summary');
  assert.equal(line.includes('Speed-leaning'), false, line);
  assert.equal(line.includes(I18n.t('po.calibration_2', null, 'pt-BR')), true, `the step's pt-BR name (po.calibration_2) is quoted: ${line}`);
});

test('#121 pt-BR: with a Cost step, the plan prompt does not ask for "Planned for Speed-leaning · …" either', () => {
  I18n.setLanguage('pt-BR');
  const line = summaryLine(PoCalibration.costPromptSection(3, 2, 'pt-BR'));
  assert.notEqual(line, '', 'the Cost section still says how to start the summary');
  assert.equal(line.includes('Speed-leaning'), false, line);
});

test('#121 pt-BR: the Cost section quotes both steps\' Portuguese names ("Mais para Velocidade · Equilibrado")', () => {
  I18n.setLanguage('pt-BR');
  const line = summaryLine(PoCalibration.costPromptSection(3, 2, 'pt-BR'));
  assert.equal(line.includes('Mais para Velocidade · Equilibrado'), true, line);
  assert.equal(line.includes('Balanced'), false, line);
});

test('#121 guard: in English the Cost section quotes "Speed-leaning · Balanced"', () => {
  assert.match(summaryLine(PoCalibration.costPromptSection(3, 2)), /Planned for Speed-leaning · Balanced/);
});

test('#121 guard: in English the plan prompt asks for "Planned for Speed-leaning"', () => {
  assert.match(summaryLine(PoCalibration.promptSection(2)), /Planned for Speed-leaning/);
  assert.match(summaryLine(PoCalibration.promptSection(2, 'en')), /Planned for Speed-leaning/);
});
