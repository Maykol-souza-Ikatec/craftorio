// #517: Settings rows keep their controls and long paths inside their card. The Settings markup
// (views/settings/settings-markup.js window.SettingsMarkup, drawn in a vm with the real select.js and
// the pt-BR catalog, as renderer-settings-sections.test.js does) and the About rows (settings.js
// renderAbout's row template) are read with no browser: test/css-layout.js cascades style.css and
// views/settings/settings.css onto them and estimates their widths (what scrollWidth catches).
//
// Contract:
// - a switch (label.switch) has a box of its own wherever it sits: an inline <label> ignores its
//   width, so outside a flex or grid row (inside a block .s-ctrl) the 36px track is 0px wide and only
//   the knob shows, out of the card (Backlog and roadmap › "Sync before a refill");
// - About › Workflows folder: a long path stays inside an 802px card (the width at 1366px), no
//   unbreakable line and no control that cannot shrink below the path;
// - Interface › Voice model: its description, holding the models folder path, wraps inside a 300px
//   label column.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const I18n = require('@craftorio/shared/i18n.js');
const { parseHtml, styleSheet, layoutOf, elements, describe } = require('../css-layout.js');
const { withIcons } = require('../kit-icons');

const DIR = path.join(__dirname, '..', '..', 'views', 'settings');
const SHEETS = ['style.css', 'views/settings/settings.css'];
const CARD = 802; // px: a Settings card at 1366px
const LABEL_COLUMN = 300; // px: the label column of a row whose control is a wide select and a button
const t = (key, params) => I18n.t(key, params, 'pt-BR');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// long paths with no break opportunity (no space, no hyphen), as a Linux install has them
const WORKFLOWS_DIR = '/home/alguem.com.um.nome.longo@empresa.exemplo.com.br/aplicativos/craftorio_versao_de_desenvolvimento/packages/workflows/defaults/bundled/workflows';
const MODELS_DIR = '/home/alguem.com.um.nome.longo@empresa.exemplo.com.br/.config/Craftorio/speech_models';

function drawnMarkup() {
  const sandbox = { t, selfHealingHtml: () => '', appUpdateHtml: () => '', console };
  sandbox.window = sandbox;
  sandbox.Select = require('../../select');
  vm.createContext(withIcons(sandbox)); // the menu's icons come from the kit (#503)
  vm.runInContext(fs.readFileSync(path.join(DIR, 'settings-markup.js'), 'utf8'), sandbox);
  return String(sandbox.SettingsMarkup());
}

// renderAbout's rows ([label, value] pairs), drawn with its own template from settings.js
function aboutRows(pairs) {
  const src = fs.readFileSync(path.join(DIR, 'settings.js'), 'utf8');
  const m = /async function renderAbout\(\) \{[\s\S]*?\.map\(\(\[k, v\]\) =>\s*(`[^`]*`)\)/.exec(src);
  assert.ok(m, 'renderAbout\'s row template not found in views/settings/settings.js: the source moved');
  const sandbox = { esc, pairs };
  vm.createContext(sandbox);
  return vm.runInContext(`pairs.map(([k, v]) => ${m[1]}).join('')`, sandbox);
}

const hasClass = (el, c) => el.classes.has(c);

test('every switch has a box of its own, so its 36px track shows inside its card', () => {
  const root = parseHtml(drawnMarkup());
  const { computed } = styleSheet(SHEETS);
  const switches = elements(root).filter((el) => el.tag === 'label' && hasClass(el, 'switch'));
  assert.ok(switches.length > 10, `the Settings switches are drawn (found ${switches.length})`);
  const boxless = switches.filter((el) => {
    const parent = computed(el.parent).display;
    const blockified = /^(inline-)?(flex|grid)$/.test(parent); // a flex or grid item is a box whatever its display
    return !blockified && computed(el).display === 'inline';
  }).map((el) => `${el.children.find((c) => c.tag === 'input')?.attrs.id || el.children.find((c) => c.tag === 'input')?.attrs['data-setting']}: an inline label (width ignored) in a ${computed(el.parent).display} ${describe(el.parent)}`);
  assert.deepEqual(boxless, [], 'a switch outside a flex row is an inline label: its track is 0px wide');
});

test('About › Workflows folder: a long path stays inside its card', () => {
  const html = `<div id="set-about" class="s-group">${aboutRows([[t('settings.about.version'), '1.11.1'], ['Electron', '39.2.4'], ['Node', '22.20.0'], [t('settings.about.workflows'), WORKFLOWS_DIR]])}</div>`;
  const root = parseHtml(html);
  const group = root.children.find((c) => c.tag);
  const out = layoutOf(styleSheet(SHEETS)).overflows(group, CARD);
  assert.deepEqual(out, [], `the About card overflows at ${CARD}px`);
});

test('Interface › Voice model: its description, with the models folder, wraps in its column', () => {
  const root = parseHtml(drawnMarkup());
  const info = elements(root).find((el) => el.attrs.id === 'set-voice-model-info');
  assert.ok(info, '#set-voice-model-info is drawn');
  // renderVoice writes it: not downloaded yet, with the folder it goes to
  info.children = [{ text: t('settings.voice.not_downloaded', { dir: MODELS_DIR }), parent: info }];
  const layout = layoutOf(styleSheet(SHEETS));
  const need = layout.minContent(info);
  assert.ok(need <= LABEL_COLUMN, `the description cannot be narrower than ${Math.round(need)}px: it runs past a ${LABEL_COLUMN}px label column`);
});
