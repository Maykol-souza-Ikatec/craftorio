// #420: the Product Owner's channel (packages/engine/service/channels/product-owner.js) writes the issues it drafts
// and files in the repository's language (the project folder's .craftorio/project.yaml `language`), whatever the
// person's interface and issues settings; a project whose manifest sets no language keeps the settings' language.
//
// Seams: the service's api['settings:set'], api['projects:create'], api['po:ask'] and api['po:file'] (preview),
// as product-owner-no-repo-25.test.js; simulation-only (the simulated draft uses Language.issueHeadings).
process.env.CRAFTORIO_MOCK_DELAY_SCALE ??= '0.05';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { makeService } = require('./helpers');

const ASK = { question: 'Login crashes every time I click save on the settings page', mock: true, mode: 'issue', attachments: [], issues: [] };

async function projectWith(api, t, manifest) {
  const folder = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'po-repo-language-420-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  if (manifest) {
    fs.mkdirSync(path.join(folder, '.craftorio'));
    fs.writeFileSync(path.join(folder, '.craftorio', 'project.yaml'), manifest);
  }
  return api['projects:create']({ name: 'field notes', folder });
}

async function draftBody(t, settingsLanguage, manifest) {
  const { api } = makeService(t);
  api['settings:set']({ language: settingsLanguage });
  const p = await projectWith(api, t, manifest);
  const asked = await api['po:ask']({ ...ASK, projectId: p.id });
  const body = String(asked?.message?.issue?.draft?.body || '');
  return { api, p, asked, body };
}

test('#420 a pt-BR interface on a repository with language: en drafts the issue with English headings', async (t) => {
  const { body } = await draftBody(t, { interface: 'pt-BR', agents: 'pt-BR', issues: 'pt-BR' }, 'version: 1\nlanguage: en\n');
  assert.match(body, /^## Tasks$/m);
  assert.doesNotMatch(body, /^## Tarefas$/m);
});

test('#420 an English interface on a repository with language: pt-BR drafts the issue with pt-BR headings', async (t) => {
  const { body } = await draftBody(t, { interface: 'en', agents: 'en', issues: 'en' }, 'version: 1\nlanguage: pt-BR\n');
  assert.match(body, /^## Tarefas$/m);
  assert.doesNotMatch(body, /^## Tasks$/m);
});

test('#420 a repository without language keeps the issues language of the settings (pt-BR)', async (t) => {
  const { body } = await draftBody(t, { interface: 'pt-BR', agents: 'pt-BR', issues: 'pt-BR' }, null);
  assert.match(body, /^## Tarefas$/m);
});

test('#420 the po:file preview on a repository with language: en keeps the English headings under a pt-BR interface', async (t) => {
  const { api, p, asked } = await draftBody(t, { interface: 'pt-BR', agents: 'pt-BR', issues: 'pt-BR' }, 'version: 1\nlanguage: en\n');
  const out = await api['po:file']({ projectId: p.id, at: asked.message.ts, action: 'create', preview: true });
  const text = JSON.stringify(out);
  assert.equal(/## Tasks/.test(text), true, 'the preview has the English heading');
  assert.equal(/## Tarefas|Relacionadas:/.test(text), false, 'no pt-BR heading in the preview');
});
