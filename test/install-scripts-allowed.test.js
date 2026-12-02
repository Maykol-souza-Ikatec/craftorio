// Every package of package-lock.json with an install script (`hasInstallScript: true`) is either approved in
// package.json's `allowScripts` (the app's update rebuilds it after `npm install --ignore-scripts`:
// packages/engine/domains/workspace/app-update.js installDependencies) or listed below as safe to skip, with
// the reason. A new dependency with an install script fails here until someone decides which.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

// Packages whose install script the update may skip, each with why the app still works without it
const SAFE_TO_SKIP = {
  // its postinstall only checks the binary; the binary comes from the optional @esbuild/<platform> package,
  // which has no script and is installed by npm itself
  esbuild: 'the binary comes from the optional @esbuild/* package',
};

// "node_modules/a/node_modules/@scope/b" → "@scope/b"
const nameOf = (key) => key.slice(key.lastIndexOf('node_modules/') + 'node_modules/'.length);

test('every package with an install script is approved in allowScripts or listed as safe to skip', () => {
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'));
  const allow = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).allowScripts || {};
  const approved = (name, version) => allow[`${name}@${version}`] === true || allow[name] === true;
  const unknown = Object.entries(lock.packages || {})
    .filter(([key, p]) => key.includes('node_modules/') && p.hasInstallScript)
    .map(([key, p]) => ({ name: nameOf(key), version: p.version }))
    .filter(({ name, version }) => !approved(name, version) && !Object.hasOwn(SAFE_TO_SKIP, name));
  assert.deepEqual(unknown.map((p) => `${p.name}@${p.version}`), [],
    'these packages have an install script the app update would skip: add each to package.json "allowScripts" '
    + '(e.g. "name@version": true, so Update now rebuilds it) or to SAFE_TO_SKIP in test/install-scripts-allowed.test.js with the reason');
});

test('an approved allowScripts entry names a package of the lockfile at that version', () => {
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'));
  const allow = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).allowScripts || {};
  const present = new Set(Object.entries(lock.packages || {}).filter(([k]) => k.includes('node_modules/')).flatMap(([k, p]) => [nameOf(k), `${nameOf(k)}@${p.version}`]));
  const stale = Object.keys(allow).filter((spec) => allow[spec] === true && !present.has(spec));
  assert.deepEqual(stale, [], 'allowScripts approves a package or version the lockfile no longer has: update the entry');
});
