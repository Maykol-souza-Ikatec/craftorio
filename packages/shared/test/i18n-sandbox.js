// A test helper (not a test): gives a bare vm sandbox what the page loads before the renderer's scripts:
// the catalog (#330), `t` and `I18n` on the sandbox and on its `window`, in the language I18n is set to
// (English by default), and the UI kit's icon set (#503, `Icons`, packages/ui-kit/test/kit-icons.js), which
// the screens call directly. The page harnesses use page-i18n.js instead.
const I18n = require('../i18n.js');
const { withIcons } = require('../../ui-kit/test/kit-icons.js');

function withI18n(sandbox) {
  sandbox.I18n = I18n;
  sandbox.t = I18n.t;
  if (sandbox.window && typeof sandbox.window === 'object' && sandbox.window !== sandbox) {
    sandbox.window.I18n = I18n;
    sandbox.window.t = I18n.t;
  }
  return withIcons(sandbox);
}

module.exports = { withI18n };
