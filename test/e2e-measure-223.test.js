// #223 (step 8 of 8 of the regrouping in screen suites): acceptance tests written before the code.
//
// After the merges, the E2E suite is measured again and the quarantine leaves for good:
//   - no scenario carries `@quarantine`;
//   - playwright.config.js drops `CRAFTORIO_E2E_QUARANTINE` and the `@quarantine` grepInvert;
//   - no suite a run executes holds more than 25 scenarios, and its budget says so;
//   - every suite is at or under its budget;
//   - the docs carry the measured numbers instead of the estimates, and the quarantine paragraph of
//     running-and-placement.md no longer says `@quarantine` is left out by default.
// Seams: e2e-suites.json, scripts/e2e-inventory.js inventory({ root }), playwright.config.js (its
// projects as Playwright reads them), docs/agents/testing/e2e-suites.md and running-and-placement.md.
// Assumptions:
// - "A suite a run executes" is every e2e-suites.json suite except `exploratory` (#222: release and
//   night only, never selected by a development run).
// - The measured numbers go in a section of e2e-suites.md that names #223; the whole-suite time of the
//   baseline table is then measured (no "not measured" left) and the "about 525 scenarios" estimate
//   of the introduction is gone.
// The numbers themselves (times, medians over 20 runs, what the screen suites caught) are a
// measurement on the owner's machine: not testable here.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const loadInventory = () => require('../scripts/e2e-inventory');
const readSuites = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'e2e-suites.json'), 'utf8')).suites;
const readDoc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const MAX_RUN_SUITE = 25;
const NOT_RUN_BY_A_RUN = new Set(['exploratory']);

const idOf = (s) => `${s.front}/${s.suite}`;

let cached = null;
function scenariosPerSuite() {
  if (cached) return cached;
  const inv = loadInventory().inventory({ root: ROOT });
  const counts = {};
  for (const s of inv.scenarios) if (s.suite) counts[s.suite] = (counts[s.suite] || 0) + 1;
  cached = { inv, counts };
  return cached;
}

test('#223 no scenario is tagged @quarantine', () => {
  const { inv } = scenariosPerSuite();
  const left = inv.scenarios.filter((s) => s.tags.includes('@quarantine')).map((s) => `${s.feature}: ${s.name}`);
  assert.deepEqual(left.slice(0, 20), [], `${left.length} scenarios still carry @quarantine`);
});

test('#223 playwright.config.js has no CRAFTORIO_E2E_QUARANTINE switch', () => {
  const src = readDoc('playwright.config.js');
  assert.equal(src.includes('CRAFTORIO_E2E_QUARANTINE'), false, 'playwright.config.js still reads CRAFTORIO_E2E_QUARANTINE');
  assert.equal(/@quarantine/.test(src), false, 'playwright.config.js still names @quarantine');
});

test('#223 no Playwright project leaves out a @quarantine title any more', (t) => {
  const file = require.resolve('../playwright.config.js');
  const names = ['CRAFTORIO_E2E_EXPLORATORY', 'CRAFTORIO_E2E_QUARANTINE', 'CRAFTORIO_E2E_SLOW', 'CRAFTORIO_E2E_WEBGL'];
  const before = Object.fromEntries(names.map((n) => [n, process.env[n]]));
  for (const m of ['log', 'info', 'warn', 'error']) t.mock.method(console, m, () => {});
  const title = 'header.feature.spec.js › Header › Opens @screen-shell-and-home @exploratory @quarantine';
  const excluded = [];
  try {
    for (const exploratory of [undefined, '1']) {
      delete require.cache[file];
      for (const n of names) delete process.env[n];
      if (exploratory) process.env.CRAFTORIO_E2E_EXPLORATORY = exploratory;
      const config = require(file);
      for (const p of config.projects) {
        const inv = p.grepInvert;
        const list = (Array.isArray(inv) ? inv : [inv]).filter(Boolean);
        // the title without @quarantine is the reference: only what @quarantine adds counts
        const out = (s) => list.some((re) => new RegExp(re.source, re.flags.replace('g', '')).test(s));
        if (out(title) && !out(title.replace(' @quarantine', ''))) excluded.push(`${exploratory ? 'exploratory run' : 'default run'}: ${p.name}`);
      }
    }
  } finally {
    delete require.cache[file];
    for (const n of names) {
      if (before[n] === undefined) delete process.env[n];
      else process.env[n] = before[n];
    }
  }
  assert.deepEqual(excluded, [], 'these projects still leave @quarantine out');
});

test('#223 no suite a run executes holds more than 25 scenarios, nor allows more in its budget', () => {
  const { counts } = scenariosPerSuite();
  const over = [];
  for (const s of readSuites()) {
    if (NOT_RUN_BY_A_RUN.has(s.suite)) continue;
    const n = counts[idOf(s)] || 0;
    if (n > MAX_RUN_SUITE) over.push(`${idOf(s)}: ${n} scenarios`);
    if (!s.budget || s.budget.scenarios > MAX_RUN_SUITE) over.push(`${idOf(s)}: budget ${s.budget ? s.budget.scenarios : 'missing'}`);
  }
  assert.deepEqual(over, []);
});

test('#223 every suite is at or under its scenario budget', () => {
  const { counts } = scenariosPerSuite();
  const over = readSuites()
    .filter((s) => (counts[idOf(s)] || 0) > s.budget.scenarios)
    .map((s) => `${idOf(s)}: ${counts[idOf(s)]} > ${s.budget.scenarios}`);
  assert.deepEqual(over, []);
});

test('#223 e2e-suites.md carries the measured numbers instead of the estimates', () => {
  const doc = readDoc('docs/agents/testing/e2e-suites.md');
  assert.equal(doc.includes('#223'), true, 'a section names #223 with the measured numbers');
  assert.equal(/not measured/i.test(doc), false, 'the whole-suite time is still "not measured"');
  assert.equal(/about 525 scenarios/.test(doc), false, 'the "about 525 scenarios" estimate is still there');
  assert.equal(doc.includes('817'), true, 'the before/after keeps the baseline of #216 (817 scenarios)');
  // a whole-suite time measured in minutes, next to the #223 numbers
  const section = doc.slice(doc.indexOf('#223'));
  assert.equal(/\d+(\.\d+)? min/.test(section), true, 'the #223 numbers give the whole-suite time in minutes');
});

test('#223 running-and-placement.md no longer says @quarantine is left out by default', () => {
  const doc = readDoc('docs/agents/testing/running-and-placement.md');
  assert.equal(/like `@quarantine`/.test(doc), false);
  assert.equal(doc.includes('CRAFTORIO_E2E_QUARANTINE'), false);
});
