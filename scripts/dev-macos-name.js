// Dev-only (#135): run from source on macOS (`npm start`), the Dock's label and the app menu's first entry
// come from the bundle that runs the app, node_modules/electron/dist/Electron.app, whose Info.plist says
// "Electron". This step sets its CFBundleName and CFBundleDisplayName to Craftorio (adding the second when
// missing), leaving every other key alone. Idempotent; does nothing off macOS or before Electron is
// installed. A packaged build never runs it: the packager names the app (apps/desktop/scripts/package.js).
//   node scripts/dev-macos-name.js            (npm start's prestart)
//   renameBundle(plistPath, name = 'Craftorio') → true when it changed the file
//   run({ platform, plistPath }) → true when it renamed the local bundle
//   electronPlistPath() → the local Electron bundle's Info.plist
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const NAME = 'Craftorio';

function electronPlistPath() {
  return path.join(ROOT, 'node_modules', 'electron', 'dist', 'Electron.app', 'Contents', 'Info.plist');
}

// The plist with `key`'s <string> set to `name`; inserted before CFBundleName (same indentation) when missing.
function setKey(text, key, name) {
  const re = new RegExp(`(<key>${key}</key>\\s*<string>)[^<]*(</string>)`);
  if (re.test(text)) return text.replace(re, (_, open, close) => `${open}${name}${close}`);
  const anchor = /([ \t]*)<key>CFBundleName<\/key>(\r?\n)/.exec(text) || /([ \t]*)<\/dict>(\r?\n|$)/.exec(text);
  if (!anchor) return text;
  const [, indent] = anchor;
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const entry = `${indent}<key>${key}</key>${eol}${indent}<string>${name}</string>${eol}`;
  return text.slice(0, anchor.index) + entry + text.slice(anchor.index);
}

function renameBundle(plistPath, name = NAME) {
  const before = fs.readFileSync(plistPath, 'utf8');
  const after = ['CFBundleName', 'CFBundleDisplayName'].reduce((text, key) => setKey(text, key, name), before);
  if (after === before) return false;
  fs.writeFileSync(plistPath, after);
  return true;
}

function run({ platform = process.platform, plistPath = electronPlistPath() } = {}) {
  if (platform !== 'darwin' || !fs.existsSync(plistPath)) return false;
  return renameBundle(plistPath);
}

module.exports = {
  electronPlistPath,
  renameBundle,
  run,
};

if (require.main === module) {
  // a cosmetic label never stops `npm start`: a read-only node_modules only warns
  try {
    if (run()) console.log(`dev-macos-name: the local Electron bundle is now named ${NAME} (#135)`);
  } catch (err) {
    console.warn(`dev-macos-name: could not rename the local Electron bundle (${err.code || err.message}); the Dock keeps saying Electron`);
  }
}
