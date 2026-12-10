// #215: FindingsModel.buttonVisible with `developerMode`: never while Developer mode is off (a lab screen), whatever
// Settings › General › "Findings button" says; on, the #361 rule (from source, or the setting) decides.
const test = require('node:test');
const assert = require('node:assert/strict');
const { buttonVisible } = require('@craftorio/shared/findings-model');

test('Developer mode off hides the button, even from source or with the setting on', () => {
  assert.equal(buttonVisible({ isPackaged: false, settings: {}, developerMode: false }), false);
  assert.equal(buttonVisible({ isPackaged: true, settings: { findingsButton: true }, developerMode: false }), false);
});

test('Developer mode on: from source, or packaged with the Findings button setting', () => {
  assert.equal(buttonVisible({ isPackaged: false, settings: {}, developerMode: true }), true);
  assert.equal(buttonVisible({ isPackaged: true, settings: {}, developerMode: true }), false);
  assert.equal(buttonVisible({ isPackaged: true, settings: { findingsButton: true }, developerMode: true }), true);
  assert.equal(buttonVisible({ isPackaged: false, settings: {}, screenshot: true, developerMode: true }), false);
});
