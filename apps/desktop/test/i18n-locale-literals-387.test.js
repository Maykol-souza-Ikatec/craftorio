// #387 the money and date guard: renderer code (fronts/ and packages/ui-kit/) never formats with a literal
// 'en-US' (toLocaleString / toLocaleDateString / toLocaleTimeString: the interface language, uiLocale() or
// I18n.formatNumber) nor builds a dollar amount by hand (`$${…}`: I18n.formatCost, which follows the display
// currency of Settings › Budget). Tests and features are left out; a line ending with `// i18n-ignore` opts out
// (English-only output, like the catalog check of i18n-catalog-check-329.test.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { sourceFiles } = require('../../../scripts/source-tree');

const ROOT = path.join(__dirname, '..', '..', '..');
const RULES = [
  { name: "toLocale*String('en-US')", re: /toLocale\w*String\(\s*['"]en-US['"]/ },
  { name: '`$${…}` (a hand-made dollar amount)', re: /\$\$\{/ },
];

function findings(root) {
  const files = sourceFiles(root).filter((f) => /^(fronts|packages\/ui-kit)\//.test(f) && !/\/(test|features)\//.test(f));
  const out = [];
  for (const file of files) {
    fs.readFileSync(path.join(root, file), 'utf8').split('\n').forEach((line, i) => {
      if (/\/\/ i18n-ignore\s*$/.test(line)) return;
      for (const rule of RULES) if (rule.re.test(line)) out.push(`${file}:${i + 1} ${rule.name}: ${line.trim().slice(0, 120)}`);
    });
  }
  return out;
}

test("#387: no literal 'en-US' formatting nor hand-made `$${…}` in fronts/ and packages/ui-kit/", () => {
  const found = findings(ROOT);
  assert.deepEqual(found, [], `Format money with I18n.formatCost and dates/numbers with uiLocale() or I18n.formatNumber:\n${found.join('\n')}`);
});

test('#387: the guard sees both patterns and honours // i18n-ignore', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || require('os').tmpdir(), 'i18n-387-'));
  try {
    fs.mkdirSync(path.join(tmp, 'packages', 'ui-kit'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ name: 'x', workspaces: ['packages/*'] }));
    fs.writeFileSync(path.join(tmp, 'packages', 'ui-kit', 'package.json'), JSON.stringify({ name: '@x/ui-kit' }));
    fs.writeFileSync(path.join(tmp, 'packages', 'ui-kit', 'a.js'), [
      "const a = n.toLocaleString('en-US');",
      'const b = `$${n}`;',
      "const c = n.toLocaleString('en-US'); // i18n-ignore",
      'const d = I18n.formatCost(n);',
    ].join('\n'));
    const found = findings(tmp);
    assert.equal(found.length, 2, found.join('\n'));
    assert.match(found[0], /a\.js:1 toLocale/);
    assert.match(found[1], /a\.js:2 `\$\$\{/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
