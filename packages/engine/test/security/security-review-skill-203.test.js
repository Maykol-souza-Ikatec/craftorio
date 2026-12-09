// #203: the security review method, our own skill skills/security-review/SKILL.md, pulled into the
// reviewer's code-review skill with `uses:` (like reuse-pass and secret-triage). Read from the bundled
// skills, the reviewer's resolved prompt through skills.js (reuse-pass-text helpers). Tests written before
// the text; every file is read inside its test so this file loads before the skill exists.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ROOT, expandSkills, skillsPrompt } = require('../reuse-pass-text');

const FILE = path.join(ROOT, 'skills', 'security-review', 'SKILL.md');
const flat = (s) => s.replace(/\s+/g, ' ');
const skill = () => {
  assert.ok(fs.existsSync(FILE), 'skills/security-review/SKILL.md exists');
  return flat(fs.readFileSync(FILE, 'utf8'));
};
const codeReview = () => fs.readFileSync(path.join(ROOT, 'skills', 'code-review', 'SKILL.md'), 'utf8');

test('#203 skills/security-review/SKILL.md exists with its name in the front matter', () => {
  assert.ok(fs.existsSync(FILE), 'skills/security-review/SKILL.md exists');
  assert.match(fs.readFileSync(FILE, 'utf8'), /^---[\s\S]*?\nname: security-review\n[\s\S]*?---/);
});

test('#203 code-review pulls security-review in with uses:, so the reviewer\'s prompt carries it', () => {
  const names = expandSkills(['code-review']).map((s) => s.name);
  assert.equal(names.includes('security-review'), true, `code-review's uses: brings security-review (got ${names.join(', ')})`);
  assert.match(skillsPrompt(['code-review'], 'reviewer'), /<skill name="security-review"[\s\S]*STRIDE/);
});

test('#203 code-review\'s Security bullet points to the security-review skill and security_findings', () => {
  const bullet = codeReview().split(/\n(?=- \*\*)/).find((b) => b.startsWith('- **Security**'));
  assert.ok(bullet, 'code-review keeps its Security bullet');
  assert.match(bullet, /security-review/);
  assert.match(bullet, /security_findings/);
});

test('#203 scope: only when the diff touches an attack surface, otherwise one line "no attack surface changed"', () => {
  const text = skill();
  assert.match(text, /attack surface/i);
  assert.match(text, /no attack surface changed/i);
  for (const surface of [/route|handler/i, /auth|session/i, /input pars/i, /shell/i, /SQL/, /HTML/, /URL/, /crypto/i, /deserializ/i, /CI workflow|workflow/i, /dependenc/i, /config/i]) {
    assert.match(text, surface);
  }
});

test('#203 threat model of the change with STRIDE', () => {
  assert.match(skill(), /STRIDE/);
  assert.match(skill(), /threat model/i);
});

test('#203 traces input to sink against OWASP Top 10 and CWE Top 25', () => {
  const text = skill();
  assert.match(text, /OWASP/);
  assert.match(text, /CWE/);
  assert.match(text, /\bsink/i);
  assert.match(text, /input/i);
  for (const cls of [/injection/i, /IDOR|access control/i, /SSRF/, /path traversal/i, /XSS/, /deserializ/i, /secret/i, /supply chain/i]) assert.match(text, cls);
});

test('#203 false-positive filter: framework protection, attacker already in control, theoretical DoS, test-only code, missing hardening', () => {
  const text = skill();
  assert.match(text, /false positive/i);
  assert.match(text, /framework/i);
  assert.match(text, /already controls|already in control|controls the machine/i);
  assert.match(text, /theoretical|DoS/i);
  assert.match(text, /test-only|test only|only in tests/i);
  assert.match(text, /hardening/i);
});

test('#203 each finding has its CWE, an exploit scenario, a confidence and a severity', () => {
  const text = skill();
  for (const field of ['cwe', 'exploit', 'confidence', 'severity']) assert.match(text, new RegExp(`\\b${field}\\b`, 'i'));
  assert.match(text, /critical/);
  assert.match(text, /high, medium,? (or |and )?low|high\/medium\/low/i);
});

test('#203 the blocking rule: critical or high, high confidence and a concrete exploit; everything else is a note', () => {
  const text = skill();
  assert.match(text, /critical or high/i);
  assert.match(text, /high confidence|confidence (is )?`?high`?/i);
  assert.match(text, /exploit/i);
  assert.match(text, /block/i);
  assert.match(text, /security notes|never blocks|does not block|non-blocking/i);
});

test('#203 credits the approaches it follows: Anthropic\'s claude-code-security-review, OWASP and STRIDE', () => {
  const text = skill();
  assert.match(text, /Anthropic/);
  assert.match(text, /claude-code-security-review/);
});

test('#203 never prints a secret\'s value and runs unattended (never asks)', () => {
  const text = skill();
  assert.match(text, /never (print|write|show|copy|quote)[^.]*secret[^.]*value|secret[^.]*value[^.]*never/i);
  assert.doesNotMatch(text, /\bask (the )?(user|owner)\b/i);
});
