// #387 the display currency of I18n.formatCost (Settings › Budget, settings.costCurrency): US$ by default in
// every language; R$ only with a rate > 0 (the engine records US$, the amount is multiplied by the rate).
const test = require('node:test');
const assert = require('node:assert/strict');
const I18n = require('../i18n');

const plain = (s) => String(s).replace(/\s/g, ' '); // Intl puts a no-break space after the symbol

test('#387: formatCost shows US$ by default, with the separators of the language', () => {
  I18n.setCurrency(null);
  assert.deepEqual(I18n.getCurrency(), { code: 'USD', rate: null });
  assert.equal(I18n.formatCost(1.5, 'en'), '$1.50');
  assert.equal(plain(I18n.formatCost(1234.5, 'pt-BR')), 'US$ 1.234,50');
  assert.equal(I18n.formatCost(0.12345, 'en', 4), '$0.1235');
});

test('#387: formatCost shows R$ with the rate, and US$ when R$ has no valid rate', () => {
  try {
    I18n.setCurrency({ code: 'BRL', rate: 5 });
    assert.deepEqual(I18n.getCurrency(), { code: 'BRL', rate: 5 });
    assert.equal(plain(I18n.formatCost(2, 'pt-BR')), 'R$ 10,00');
    assert.equal(plain(I18n.formatCost(null, 'pt-BR')), 'R$ 0,00');
    for (const rate of [null, 0, -1, 'x']) {
      I18n.setCurrency({ code: 'BRL', rate });
      assert.equal(plain(I18n.formatCost(2, 'pt-BR')), 'US$ 2,00', `rate ${rate}`);
    }
    I18n.setCurrency({ code: 'EUR', rate: 0.9 });
    assert.equal(I18n.formatCost(2, 'en'), '$2.00');
  } finally {
    I18n.setCurrency(null);
  }
});
