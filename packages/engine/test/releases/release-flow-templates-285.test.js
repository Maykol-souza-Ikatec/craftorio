// #285: the release-flow templates ci.yaml's `template` input applies (packages/engine/domains/releases/release-flow-templates.js).
// Acceptance tests written before the code: the module is required inside each test.
// Contract assumed by these tests:
// - RELEASE_FLOWS: ['milestone', 'per-merge', 'train', 'rc-stable'], the release workflow variants flowOf
//   (release-overview.js) knows.
// - applyReleaseFlowTemplate(repoDir, flow, { platform = 'github' } = {}) → { files, secrets }:
//   files: the paths it wrote, relative to repoDir ('/'-separated): at least one .github/workflows/*.yml,
//   .craftorio/project.yaml (naming the flow; the other keys of an existing one kept) and .changeset/config.json
//   (valid JSON); secrets: the names of the secrets the pipeline needs, for the owner to add on the platform
//   (non-empty for a flow that publishes: rc-stable at least). A file only refers to a secret as
//   `${{ secrets.NAME }}`, never with a value. An unknown flow throws and writes nothing.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const yaml = require('js-yaml');

const load = () => require('../../domains/releases/release-flow-templates');
const tmpRepo = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-285-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const posix = (p) => String(p).split(path.sep).join('/');
const read = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
const listAll = (dir, base = dir) => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? listAll(path.join(dir, e.name), base) : [posix(path.relative(base, path.join(dir, e.name)))]));

test('#285 RELEASE_FLOWS lists the four release flows, the ones the Releases screen reads from the release variant', () => {
  const { RELEASE_FLOWS } = load();
  const { flowOf } = require('../../domains/releases/release-overview');
  assert.deepEqual([...RELEASE_FLOWS], ['milestone', 'per-merge', 'train', 'rc-stable']);
  assert.deepEqual(RELEASE_FLOWS.map((f) => flowOf({ workflows: [{ name: 'release', variant: f }] })), ['milestone', 'per_merge', 'train', 'rc_stable']);
});

test('#285 applying a template writes a GitHub Actions workflow, the project manifest and the changesets config', (t) => {
  const { applyReleaseFlowTemplate } = load();
  const dir = tmpRepo(t);
  const out = applyReleaseFlowTemplate(dir, 'rc-stable');
  const files = out.files.map(posix);
  assert.ok(files.some((f) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(f)), files.join(', '));
  assert.ok(files.includes('.craftorio/project.yaml'), files.join(', '));
  assert.ok(files.includes('.changeset/config.json'), files.join(', '));
  assert.deepEqual(files.filter((f) => !fs.existsSync(path.join(dir, f))), [], 'every listed file is written');
  assert.equal(typeof JSON.parse(read(dir, '.changeset/config.json')), 'object');
  assert.ok(read(dir, '.craftorio/project.yaml').includes('rc-stable'), 'the manifest names the flow');
});

test('#285 rc-stable publishes release candidates, and its workflows differ from milestone\'s', (t) => {
  const { applyReleaseFlowTemplate } = load();
  const rcDir = tmpRepo(t);
  const msDir = tmpRepo(t);
  const rc = applyReleaseFlowTemplate(rcDir, 'rc-stable').files.map(posix).filter((f) => f.startsWith('.github/workflows/'));
  const ms = applyReleaseFlowTemplate(msDir, 'milestone').files.map(posix).filter((f) => f.startsWith('.github/workflows/'));
  const rcText = rc.map((f) => read(rcDir, f)).join('\n');
  const msText = ms.map((f) => read(msDir, f)).join('\n');
  assert.match(rcText, /rc/);
  assert.notEqual(rcText, msText);
});

test('#285 every flow writes its files; a flow that publishes lists the secrets the owner must add', (t) => {
  const { applyReleaseFlowTemplate, RELEASE_FLOWS } = load();
  for (const flow of RELEASE_FLOWS) {
    const out = applyReleaseFlowTemplate(tmpRepo(t), flow);
    assert.ok(out.files.length >= 3, `${flow}: ${out.files.join(', ')}`);
    assert.ok(Array.isArray(out.secrets), `${flow}: secrets is a list`);
    for (const name of out.secrets) assert.match(name, /^[A-Z][A-Z0-9_]+$/, `${flow}: secret name ${name}`);
  }
  const rc = applyReleaseFlowTemplate(tmpRepo(t), 'rc-stable');
  assert.ok(rc.secrets.length > 0, 'rc-stable publishes: it needs a secret');
});

test('#285 no written file holds a secret value: secrets appear only as ${{ secrets.NAME }}', (t) => {
  const { applyReleaseFlowTemplate, RELEASE_FLOWS } = load();
  for (const flow of RELEASE_FLOWS) {
    const dir = tmpRepo(t);
    const out = applyReleaseFlowTemplate(dir, flow);
    for (const rel of out.files.map(posix)) {
      const text = read(dir, rel);
      for (const name of out.secrets) {
        // the references, then an env key that takes one (NAME: ${{ secrets.NAME }}): nothing else may name it
        const left = text
          .replace(new RegExp(`\\$\\{\\{\\s*secrets\\.${name}\\s*\\}\\}`, 'g'), '__REF__')
          .replace(new RegExp(`\\b${name}\\s*[:=]\\s*["']?__REF__`, 'g'), '');
        const lines = left.split('\n').filter((line) => new RegExp(`\\b${name}\\b`).test(line));
        assert.deepEqual(lines, [], `${flow} ${rel}: ${name} outside a \${{ secrets.${name} }} reference`);
      }
    }
  }
});

test('#285 an unknown flow throws and writes nothing', (t) => {
  const { applyReleaseFlowTemplate } = load();
  const dir = tmpRepo(t);
  assert.throws(() => applyReleaseFlowTemplate(dir, 'weekly'));
  assert.deepEqual(listAll(dir), []);
});

test('#285 an existing .craftorio/project.yaml keeps its other keys', (t) => {
  const { applyReleaseFlowTemplate } = load();
  const dir = tmpRepo(t);
  fs.mkdirSync(path.join(dir, '.craftorio'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.craftorio', 'project.yaml'), 'name: demo\ncommit_convention: free\n');
  applyReleaseFlowTemplate(dir, 'train');
  const text = read(dir, '.craftorio/project.yaml');
  const doc = yaml.load(text);
  assert.equal(doc.name, 'demo');
  assert.equal(doc.commit_convention, 'free');
  assert.ok(text.includes('train'), 'the manifest names the flow');
});
