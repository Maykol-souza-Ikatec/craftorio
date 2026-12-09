// #420: `.craftorio/project.yaml` can name the repository's language (`language: <BCP-47>`, e.g. en, pt-BR):
// what Craftorio writes into the repository in (issues, PR/MR titles and bodies, commit messages, branch
// names, the documents' source file), whatever the person's interface language. Absent: today's behaviour.
// Acceptance tests, written before the code.
//
// Seam (the interface these tests assume):
//   const { parseManifest, readManifest } = require('../../domains/project/project-manifest');
//   parseManifest(text) -> { ...as today, language }
//     language: the code as written ('en', 'pt-BR'); absent -> null; not a language tag -> null and an
//     entry of `errors` naming language
//   readManifest(folder) -> the same, read from <folder>/.craftorio/project.yaml
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseManifest, readManifest } = require('../../domains/project/project-manifest');

const WORKFLOWS = `version: 1
workflows:
  - name: feature
    category: feature
`;
const REPO_ROOT = path.join(__dirname, '..', '..', '..', '..');

test('#420 a manifest with language: en reads the language as en', () => {
  assert.equal(parseManifest(`${WORKFLOWS}language: en\n`).language, 'en');
});

test('#420 a manifest with language: pt-BR keeps the code as written', () => {
  assert.equal(parseManifest(`${WORKFLOWS}language: pt-BR\n`).language, 'pt-BR');
});

test('#420 a valid language adds no error to the manifest', () => {
  const m = parseManifest(`${WORKFLOWS}language: pt-BR\n`);
  assert.deepEqual(m.errors, []);
  assert.equal(m.workflows.length, 1);
});

test('#420 a manifest without language reads the language as null', () => {
  assert.equal(parseManifest(WORKFLOWS).language, null);
});

test('#420 a language that is not a language tag reads null with an error naming language', () => {
  const m = parseManifest(`${WORKFLOWS}language: "not a language!"\n`);
  assert.equal(m.language, null);
  assert.equal(m.errors.some((e) => /language/.test(e)), true, m.errors.join(' | '));
});

test('#420 a number as the language reads null with an error naming language', () => {
  const m = parseManifest(`${WORKFLOWS}language: 42\n`);
  assert.equal(m.language, null);
  assert.equal(m.errors.some((e) => /language/.test(e)), true, m.errors.join(' | '));
});

test('#420 readManifest reads the language of a folder\'s .craftorio/project.yaml', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manifest-language-420-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, '.craftorio'));
  fs.writeFileSync(path.join(dir, '.craftorio', 'project.yaml'), `${WORKFLOWS}language: en\n`);
  assert.equal(readManifest(dir).language, 'en');
});

// review round 1: the screens get the language through projects.withManifest (listProjects)
function folderWithManifest(t, text) {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'with-manifest-420-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  if (text != null) {
    fs.mkdirSync(path.join(dir, '.craftorio'));
    fs.writeFileSync(path.join(dir, '.craftorio', 'project.yaml'), text);
  }
  return dir;
}

test('#420 withManifest gives the project its manifest language, even when the manifest only sets a language', (t) => {
  const projects = require('../../domains/project/projects');
  const p = projects.withManifest({ id: 'demo', folder: folderWithManifest(t, 'version: 1\nlanguage: en\n') });
  assert.equal(p.manifest?.language, 'en');
});

test('#420 withManifest gives no manifest language to a project whose manifest sets none', (t) => {
  const projects = require('../../domains/project/projects');
  const p = projects.withManifest({ id: 'demo', folder: folderWithManifest(t, WORKFLOWS) });
  assert.equal(p.manifest?.language ?? null, null);
  const bare = projects.withManifest({ id: 'bare', folder: folderWithManifest(t, null) });
  assert.equal(bare.manifest?.language ?? null, null);
});

test('#420 this repository\'s own manifest says its language is en', () => {
  assert.equal(readManifest(REPO_ROOT).language, 'en');
});
