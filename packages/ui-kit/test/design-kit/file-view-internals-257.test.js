// #257 internals: the file view's range parser (a report's `lines` is free text) and the Quality tab's readable
// path (ArchitectureFactsView.shortPath).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ArchitectureFactsView = require('@craftorio/shared/architecture-facts-view.js');

function fileView() {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', '..', 'file-view.js'), 'utf8'), { window });
  return window.FileView;
}

test('#257 parseRanges reads single lines, ranges and several ranges in one entry', () => {
  // the vm's arrays come from another realm: compared as plain JSON
  const parseRanges = (r) => JSON.parse(JSON.stringify(fileView().parseRanges(r)));
  assert.deepEqual(parseRanges(['12-20', '4', ' 7 - 9 ']), [[12, 20], [4, 4], [7, 9]]);
  assert.deepEqual(parseRanges(['12-40, 60-80']), [[12, 40], [60, 80]]);
  assert.deepEqual(parseRanges('3; 9-5'), [[3, 3], [5, 9]]);
  assert.deepEqual(parseRanges(['see above', '', null]), []);
});

test('#257 shortPath keeps a short path, cuts folders from the left, never invents a folder', () => {
  const { shortPath } = ArchitectureFactsView;
  assert.equal(shortPath('src/a.js'), 'src/a.js');
  assert.equal(shortPath('packages/engine/domains/po/product-owner.js'), '…/domains/po/product-owner.js');
  const rootName = 'a-very-long-file-name-at-the-root-of-the-project.js';
  assert.equal(shortPath(rootName), rootName);
  const deepLong = `dir/${rootName}`;
  assert.equal(shortPath(deepLong), `…/${rootName}`);
});
