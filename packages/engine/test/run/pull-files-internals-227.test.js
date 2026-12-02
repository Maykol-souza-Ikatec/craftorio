// #227 internals of domains/run/pull-files.js: the patch parser's edge cases and the viewed marks' file.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { hunksOf, readViewed, setViewed } = require('../../domains/run/pull-files');

test('#227 hunksOf skips "\\ No newline at end of file", a trailing newline and CRLF endings', () => {
  const patch = '@@ -1,2 +1,2 @@ top\r\n a\r\n-b\r\n\\ No newline at end of file\r\n+c\r\n';
  assert.deepEqual(hunksOf(patch), [{ header: '@@ -1,2 +1,2 @@ top', lines: [
    { kind: 'context', old: 1, new: 1, text: 'a' },
    { kind: 'del', old: 2, new: null, text: 'b' },
    { kind: 'add', old: null, new: 2, text: 'c' },
  ] }]);
  assert.deepEqual(hunksOf(''), []);
  assert.deepEqual(hunksOf(null), []);
});

test('#227 the viewed marks are kept per PR (the URL normalised), and the last one cleared drops the PR', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pull-viewed-227-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'pulls', 'viewed.json');
  const url = 'https://github.com/acme/shop/pull/11';
  assert.deepEqual([...readViewed(file, url)], []);
  setViewed(file, url, 'b.js', true);
  setViewed(file, `${url}/`, 'a.js', true);
  assert.deepEqual([...readViewed(file, url)].sort(), ['a.js', 'b.js']);
  assert.deepEqual([...readViewed(file, 'https://github.com/acme/shop/pull/12')], []);
  setViewed(file, url, 'a.js', false);
  setViewed(file, url, 'b.js', false);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), {});
});
