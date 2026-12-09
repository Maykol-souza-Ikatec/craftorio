// #361 the design frames of an issue are found as its mockups: a link to an HTML frame under the documents
// repository's assets/issues/<topic>/ (frozen Claude Design frames), besides the spec's own files (#670)
const test = require('node:test');
const assert = require('node:assert/strict');
const { issueMockups } = require('../../engine/ui-review-checks');

test('#361 a link to a frame under assets/issues/ is a mockup', () => {
  const url = 'https://raw.githubusercontent.com/acme/docs/main/assets/issues/mockups-redesign/Ca.dc.html';
  assert.deepEqual(issueMockups(`Design: [Ca.dc.html](${url})`), [{ file: 'Ca.dc.html', ref: url }]);
});

test('#361 an outside HTML page is still not a mockup (#670)', () => {
  assert.deepEqual(issueMockups('[guide](https://site.example/docs/page.html)'), []);
});

test('#361 the spec\'s own files are found as before', () => {
  assert.deepEqual(issueMockups('see docs/work/2026-12-06-x/mock-1.png').map((m) => m.file), ['mock-1.png']);
});
