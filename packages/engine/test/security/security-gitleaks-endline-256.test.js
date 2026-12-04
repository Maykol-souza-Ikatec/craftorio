// #256: a gitleaks finding keeps its end line when the secret spans lines (a private key), so the Security tab's
// file view masks the whole block; a one-line secret has no endLine key.
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseGitleaks } = require('../../domains/security/security-parsers');

test('#256 gitleaks: a secret from line 3 to line 7 gives line 3 and endLine 7; a one-line secret no endLine', () => {
  const [key, token] = parseGitleaks([
    { rule: 'private-key', file: 'deploy/id_rsa', line: 3, endLine: 7, commit: 'abc' },
    { rule: 'generic-api-key', file: 'config/app.env', line: 2, endLine: 2, commit: 'abc' },
  ]);
  assert.deepEqual([key.line, key.endLine], [3, 7]);
  assert.equal(token.line, 2);
  assert.equal('endLine' in token, false);
});
