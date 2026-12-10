// #215: scripts/screenshot.js writes Developer mode on for a capture of a lab screen (LAB_VIEWS, before the app
// loads). The list must stay the views whose nav entry says `lab: true`, plus the Findings button, or a capture of a
// screen that joins or leaves the lab lands on Home without a word.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

function labViewsInSource() {
  const out = [];
  const roots = [path.join(ROOT, 'packages', 'ui-kit', 'views')];
  for (const front of fs.readdirSync(path.join(ROOT, 'fronts'))) roots.push(path.join(ROOT, 'fronts', front, 'views'));
  for (const dir of roots.filter((d) => fs.existsSync(d))) {
    for (const view of fs.readdirSync(dir)) {
      const file = path.join(dir, view, `${view}.js`);
      if (fs.existsSync(file) && /\blab:\s*true\b/.test(fs.readFileSync(file, 'utf8'))) out.push(view);
    }
  }
  return out.sort();
}

test('LAB_VIEWS is the views with nav.lab plus findings', () => {
  const { LAB_VIEWS } = require('../scripts/screenshot');
  assert.deepEqual([...LAB_VIEWS].sort(), [...labViewsInSource(), 'findings'].sort());
});

// #388: `--developer-mode off` captures a lab screen's lab panel
test('#388 --developer-mode takes the value off, and the usage names it', () => {
  const { parseArgs, usage } = require('../scripts/screenshot');
  const a = parseArgs(['--view', 'inbox', '--developer-mode', 'off']);
  assert.equal(a.view, 'inbox');
  assert.equal(a.developerMode, 'off');
  assert.match(String(typeof usage === 'function' ? usage() : usage), /--developer-mode off/);
});
