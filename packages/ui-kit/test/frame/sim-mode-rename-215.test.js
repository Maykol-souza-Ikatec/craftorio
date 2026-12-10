// #215 rename guard (written before the code): today's Developer mode becomes Simulation mode in the
// page's code: simulationMode() replaces devMode(), the `.sim-only` class replaces `.dev-only` and the
// body's `sim-mode` replaces `dev-mode`; the sidebar's LAB badge (.nav-lab) has its style.
// Seam: the page's sources (fronts/*, packages/ui-kit, the apps' renderer index.html), tests and E2E
// steps left out.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const SKIP = new Set(['node_modules', 'test', 'tests', 'features', 'dist', 'out', 'coverage']);

function sources(dir, out = []) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP.has(e.name)) sources(p, out); continue; }
    if (/\.(js|html|css)$/.test(e.name)) out.push(p);
  }
  return out;
}

const pageSources = () => [
  ...sources(path.join(ROOT, 'fronts')),
  ...sources(path.join(ROOT, 'packages', 'ui-kit')),
  ...['desktop', 'web'].map((a) => path.join(ROOT, 'apps', a, 'renderer', 'index.html')).filter((f) => fs.existsSync(f)),
];
const rel = (f) => path.relative(ROOT, f).split(path.sep).join('/');
const offenders = (re) => pageSources().filter((f) => re.test(fs.readFileSync(f, 'utf8'))).map(rel);

test('#215 no page code calls devMode() any more (simulationMode() replaces it)', () => {
  assert.deepEqual(offenders(/\bdevMode\s*\(/), []);
});

test('#215 no page markup or style uses the dev-only / dev-mode classes any more (sim-only / sim-mode replace them)', () => {
  assert.deepEqual(offenders(/\bdev-only\b|\bdev-mode\b/), []);
});

test('#215 style.css hides .sim-only outside sim-mode and styles the LAB badge (.nav-badge.nav-lab)', () => {
  const css = fs.readFileSync(path.join(ROOT, 'packages', 'ui-kit', 'style.css'), 'utf8');
  assert.equal(/body:not\(\.sim-mode\)\s+\.sim-only\b/.test(css), true, 'a body:not(.sim-mode) .sim-only rule');
  assert.equal(/\.nav-badge\.nav-lab\b|\.nav-lab\.nav-badge\b/.test(css), true, 'a .nav-badge.nav-lab rule');
});
