// #420: the repository's language (`.craftorio/project.yaml` `language:`) travels in the settings object as
// `language.repository`, e.g. { language: { interface: 'pt-BR', repository: 'en' } }. It is what goes into the
// repository (issues, PR/MR titles and bodies, commit messages, branch names, the documents' source file),
// whatever the person's choices; the interface (chat replies, step output prose, handoff notes) keeps the
// person's language. No repository language: today's behaviour. Acceptance tests, written before the code.
const test = require('node:test');
const assert = require('node:assert/strict');
const { agentsLanguage, issuesLanguage, languageLine } = require('../language');

const PT_ON_EN_REPO = { language: { interface: 'pt-BR', repository: 'en' } };

test('#420 the repository language is the issues language over a pt-BR interface', () => {
  assert.equal(issuesLanguage(PT_ON_EN_REPO), 'en');
});

test('#420 the repository language wins over an explicit issues language', () => {
  assert.equal(issuesLanguage({ language: { interface: 'pt-BR', issues: 'pt-BR', repository: 'en' } }), 'en');
});

test('#420 a pt-BR repository writes its issues in pt-BR under an English interface', () => {
  assert.equal(issuesLanguage({ language: { interface: 'en', repository: 'pt-BR' } }), 'pt-BR');
});

test('#420 the agents keep the person\'s interface language on a repository with its own language', () => {
  assert.equal(agentsLanguage(PT_ON_EN_REPO), 'pt-BR');
});

test('#420 without a repository language the issues follow the interface as today', () => {
  assert.equal(issuesLanguage({ language: { interface: 'pt-BR' } }), 'pt-BR');
});

test('#420 the [Language] line keeps chat replies in the person\'s language', () => {
  assert.equal(/chat replies[^;]*Português \(Brasil\)/.test(languageLine(PT_ON_EN_REPO)), true);
});

test('#420 the [Language] line names the repository language for commit messages', () => {
  assert.equal(/commit messages[^;.]*English/.test(languageLine(PT_ON_EN_REPO)), true);
});

test('#420 the [Language] line names the repository language for branch names', () => {
  assert.equal(/branch names[^;.]*English/i.test(languageLine(PT_ON_EN_REPO)), true);
});

test('#420 the [Language] line names the repository language for the documents\' source file', () => {
  assert.equal(/documents[^;]*English/.test(languageLine(PT_ON_EN_REPO)), true);
});
