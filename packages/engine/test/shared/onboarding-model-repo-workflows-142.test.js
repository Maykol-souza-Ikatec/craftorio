// #142 acceptance, written before the code: the onboarding's defaults for a repository with its own workflows
// (fixture copies named ai-development-local-hero.yaml and ai-development-remote-hero.yaml, as this repository
// kept under .craftorio/workflows/ before #306). The project's default
// workflow (the roadmap's and the Product Owner's) is the repository's: its local hero in the local way of
// working, its remote hero in Remote PR; a repository without workflows of its own keeps today's default.
//
// The contract assumed here:
// - NEW OnboardingModel.repoDefaultWorkflow(entries, mode) (packages/shared/onboarding-model.js, shared by the wizard
//   and the engine): `entries` the repository's workflow entries as api.listWorkflows({ projectId, repositoryOnly })
//   gives them ({ file, name, origin: 'repository', accepted }), `mode` step 3's way of working ('local' | 'remote');
//   → the default's name without .yaml, or null when the repository has no workflow of its own;
// - once the wizard saved that name as the record's `defaultWorkflow` (with the repository's workflows as its set),
//   DefaultWorkflow.projectDefault and kindEntry(…, 'feature') (what the roadmap and the Product Owner start) give it;
// - the catalogs have the new step 3 words: en "Repository workflows", "Also use the app's workflows"; pt-BR
//   "Workflows do repositório", "Usar também os do app" (any key: the values are checked).
// Not here: a not accepted repository workflow is not started by the roadmap; that is
// packages/engine/test/service/roadmap-repository-workflow.test.js ("an unaccepted repository-only workflow stops the
// roadmap asking for acceptance").
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const loadModel = () => require('@craftorio/shared/onboarding-model');
const loadDefaults = () => require('@craftorio/shared/default-workflow');

const LOCAL_HERO = 'ai-development-local-hero';
const REMOTE_HERO = 'ai-development-remote-hero';
const entry = (name, accepted, file = `${name}.yaml`) => ({ file, name, origin: 'repository', projectId: 'p1', commit: 'c0ffee1', accepted });
const TWO = [entry(LOCAL_HERO, true), entry(REMOTE_HERO, false)];
const I18N = path.join(__dirname, '..', '..', '..', 'shared', 'i18n');
const values = (lang) => Object.values(JSON.parse(fs.readFileSync(path.join(I18N, `${lang}.json`), 'utf8'))).map(String);

test('#142 repoDefaultWorkflow: the local hero in the local way of working', () => {
  const M = loadModel();
  assert.equal(typeof M.repoDefaultWorkflow, 'function', 'OnboardingModel.repoDefaultWorkflow');
  assert.equal(M.repoDefaultWorkflow(TWO, 'local'), LOCAL_HERO);
});

test('#142 repoDefaultWorkflow: the remote hero in Remote PR', () => {
  const M = loadModel();
  assert.equal(typeof M.repoDefaultWorkflow, 'function', 'OnboardingModel.repoDefaultWorkflow');
  assert.equal(M.repoDefaultWorkflow(TWO, 'remote'), REMOTE_HERO);
});

test('#142 repoDefaultWorkflow: whether accepted or not, and whatever the entries\' order or folder', () => {
  const M = loadModel();
  assert.equal(typeof M.repoDefaultWorkflow, 'function', 'OnboardingModel.repoDefaultWorkflow');
  const reversed = [entry(REMOTE_HERO, true, `workflows/${REMOTE_HERO}.yaml`), entry(LOCAL_HERO, false, `workflows/${LOCAL_HERO}.yaml`)];
  assert.equal(M.repoDefaultWorkflow(reversed, 'local'), LOCAL_HERO, 'a not accepted local hero is still the default (it runs once accepted)');
  assert.equal(M.repoDefaultWorkflow(reversed, 'remote'), REMOTE_HERO);
});

test('#142 repoDefaultWorkflow: no repository workflow, no repository default (today\'s default applies)', () => {
  const M = loadModel();
  assert.equal(typeof M.repoDefaultWorkflow, 'function', 'OnboardingModel.repoDefaultWorkflow');
  assert.equal(M.repoDefaultWorkflow([], 'local'), null);
  assert.equal(M.repoDefaultWorkflow(null, 'remote'), null);
  assert.equal(M.repoDefaultWorkflow(undefined, undefined), null);
});

test('#142 guard: a record saved with the repository\'s default gives it to the roadmap and the Product Owner', () => {
  const D = loadDefaults();
  for (const name of [LOCAL_HERO, REMOTE_HERO]) {
    const project = { id: 'p1', repo: 'https://github.com/o/r.git', defaultWorkflow: name, workflows: TWO.map((w) => ({ name: w.name, origin: 'repository', category: 'build' })) };
    assert.equal(D.projectDefault(project, null), name, 'the project\'s default');
    assert.equal(String(D.kindEntry(project, null, 'feature')?.name || '').replace(/\.ya?ml$/, ''), name, 'the Product Owner\'s Feature');
  }
});

test('#142 the catalogs have step 3\'s new words in English and pt-BR', () => {
  const en = values('en');
  const pt = values('pt-BR');
  assert.equal(en.includes('Repository workflows'), true, 'en "Repository workflows"');
  assert.equal(en.includes('Also use the app\'s workflows'), true, 'en "Also use the app\'s workflows"');
  assert.equal(pt.includes('Workflows do repositório'), true, 'pt-BR "Workflows do repositório"');
  assert.equal(pt.includes('Usar também os do app'), true, 'pt-BR "Usar também os do app"');
  assert.equal(pt.includes('Revisar e aceitar'), true, 'pt-BR "Revisar e aceitar" (kept)');
});

// review round 2: the listing (api.listWorkflows({ repositoryOnly })) also carries the manifest's error entry
// (packages/engine/service/areas/workflows.js: file 'project.yaml', origin 'repository', no `accepted`, an `error`)
const MANIFEST_ERROR = { file: 'project.yaml', name: '.craftorio/project.yaml', origin: 'repository', projectId: 'p1', error: 'bad yaml', steps: [] };

test('#142 repoWorkflowEntries: the real workflow entries only, not the manifest\'s error entry nor the app\'s', () => {
  const M = loadModel();
  const list = [MANIFEST_ERROR, ...TWO, { file: 'feature.yaml', name: 'feature', origin: 'bundled' }];
  assert.deepEqual(M.repoWorkflowEntries(list).map((e) => e.file), [`${LOCAL_HERO}.yaml`, `${REMOTE_HERO}.yaml`]);
  assert.deepEqual(M.repoWorkflowEntries(undefined), []);
  assert.deepEqual(M.repoWorkflowEntries(null), []);
});

test('#142 repoDefaultWorkflow: the manifest\'s error entry is never the default', () => {
  const M = loadModel();
  assert.equal(M.repoDefaultWorkflow([MANIFEST_ERROR], 'local'), null);
  assert.equal(M.repoDefaultWorkflow([MANIFEST_ERROR, entry(REMOTE_HERO, true)], 'local'), REMOTE_HERO);
});

test('#142 repoWorkflowName: the file\'s basename without .yaml, whatever the YAML\'s metadata.name says', () => {
  const M = loadModel();
  assert.equal(M.repoWorkflowName({ file: 'ai-development-local-hero.yaml', name: 'AI Development (local hero)' }), LOCAL_HERO);
  assert.equal(M.repoWorkflowName({ file: 'workflows/remote.yml', name: 'x' }), 'remote');
  assert.equal(M.repoWorkflowName({ name: 'only-a-name' }), 'only-a-name');
  assert.equal(M.repoWorkflowName({ file: 'Ação.yaml' }), 'Ação');
});

test('#142 repoDefaultWorkflow: named by the file when metadata.name differs', () => {
  const M = loadModel();
  const odd = [entry('Local Hero', true, `${LOCAL_HERO}.yaml`), entry('Remote Hero', true, `${REMOTE_HERO}.yaml`)];
  assert.equal(M.repoDefaultWorkflow(odd, 'local'), LOCAL_HERO);
  assert.equal(M.repoDefaultWorkflow(odd, 'remote'), REMOTE_HERO);
});
