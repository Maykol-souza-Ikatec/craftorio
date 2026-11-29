// #158: a repository's visibility and a private security advisory, read and created through the platform's CLI
// (run-pr.js readRepoVisibility / createAdvisory) with an injected reader standing in for gh/glab: a known
// visibility in lower case, null when nothing can be read (no repository, a CLI failure, an unexpected answer);
// the advisory's draft file is sent to `gh api … security-advisories` and removed afterwards, on a failure too;
// GitLab has no advisory and nothing is written.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readRepoVisibility, createAdvisory } = require('../../domains/run/run-pr');

const GITHUB = { id: 'demo', repo: 'https://github.com/acme/demo-app' };
const GITLAB = { id: 'demo', repo: 'https://gitlab.com/acme/demo-app' };

function tmpDir(t) {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'vis158-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('#158 readRepoVisibility: GitHub\'s answer, in lower case', async () => {
  const asked = [];
  const reader = async (cli, args) => { asked.push([cli, ...args].join(' ')); return { visibility: 'PUBLIC' }; };
  assert.equal(await readRepoVisibility(GITHUB, { reader }), 'public');
  assert.equal(asked.length, 1);
  assert.match(asked[0], /acme\/demo-app/);
});

test('#158 readRepoVisibility: GitLab\'s private and internal repositories', async () => {
  assert.equal(await readRepoVisibility(GITLAB, { reader: async () => ({ visibility: 'private' }) }), 'private');
  assert.equal(await readRepoVisibility(GITLAB, { reader: async () => ({ visibility: 'internal' }) }), 'internal');
});

test('#158 readRepoVisibility: a CLI failure, an empty or odd answer, or no repository is null', async () => {
  assert.equal(await readRepoVisibility(GITHUB, { reader: async () => { throw new Error('gh is not installed'); } }), null);
  assert.equal(await readRepoVisibility(GITHUB, { reader: async () => null }), null);
  assert.equal(await readRepoVisibility(GITHUB, { reader: async () => ({ visibility: 'secret' }) }), null);
  let asked = 0;
  assert.equal(await readRepoVisibility({ id: 'x', repo: '' }, { reader: async () => { asked++; return { visibility: 'public' }; } }), null);
  assert.equal(asked, 0, 'no CLI call without a repository');
});

test('#158 createAdvisory: the draft goes to gh api security-advisories, the file is removed, the URL returned', async (t) => {
  const file = path.join(tmpDir(t), 'sec', 'advisory-draft.json');
  let sent = null;
  const reader = async (cli, args) => {
    const at = args.indexOf('--input');
    sent = { line: [cli, ...args].join(' '), draft: JSON.parse(fs.readFileSync(args[at + 1], 'utf8')) };
    return { html_url: 'https://github.com/acme/demo-app/security/advisories/GHSA-aaaa-bbbb-cccc', ghsa_id: 'GHSA-aaaa-bbbb-cccc' };
  };
  const out = await createAdvisory(GITHUB, { summary: 'lodash', cve_id: 'CVE-2021-23337' }, { file, reader });
  assert.deepEqual(out, { url: 'https://github.com/acme/demo-app/security/advisories/GHSA-aaaa-bbbb-cccc', id: 'GHSA-aaaa-bbbb-cccc' });
  assert.match(sent.line, /repos\/acme\/demo-app\/security-advisories/);
  assert.match(sent.line, /POST/);
  assert.deepEqual(sent.draft, { summary: 'lodash', cve_id: 'CVE-2021-23337' });
  assert.equal(fs.existsSync(file), false, 'the draft file is removed');
});

test('#158 createAdvisory: a refused call (no permission) rejects and still removes the draft file', async (t) => {
  const file = path.join(tmpDir(t), 'advisory-draft.json');
  const reader = async () => { throw new Error('HTTP 403: Resource not accessible by integration'); };
  await assert.rejects(() => createAdvisory(GITHUB, { summary: 'x' }, { file, reader }), /403/);
  assert.equal(fs.existsSync(file), false);
});

test('#158 createAdvisory: GitLab has no private advisory, nothing written or called', async (t) => {
  const file = path.join(tmpDir(t), 'advisory-draft.json');
  let asked = 0;
  await assert.rejects(() => createAdvisory(GITLAB, { summary: 'x' }, { file, reader: async () => { asked++; return {}; } }), /GitHub/);
  assert.equal(asked, 0);
  assert.equal(fs.existsSync(file), false);
});
