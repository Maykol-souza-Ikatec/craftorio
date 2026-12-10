// #387 acceptance (code first): engine messages shown in the pt-BR interface read in Portuguese:
// - releaseNotes (domains/releases/releases.js) with no issue: "No issue closed by this release.";
// - the simulated local merge (engine/machine-actions.js simulated().mergeLocal) carries a message_key the
//   screens translate ("[mock] local merge not executed");
// - the release analysis' findings (domains/releases/release-analysis.js, "No changelog…" / "Add a changelog…")
//   have a pt-BR text under the key the Releases screen reads (release_analysis.<id>_title / _suggestion_title).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const I18n = require('@craftorio/shared/i18n');

test.afterEach(() => I18n.setLanguage('en'));

test('#387 release notes in pt-BR: a release with no issue says so in Portuguese', () => {
  const { releaseNotes } = require('../../domains/releases/releases');
  const notes = releaseNotes({ version: 'v1.2.0', issues: [], runs: [], lang: 'pt-BR' });
  assert.match(notes, /Nenhuma issue fechada por esta release\./);
  assert.doesNotMatch(notes, /No issue closed by this release/);
});

test('#387 release notes without a language stay in English', () => {
  const { releaseNotes } = require('../../domains/releases/releases');
  assert.match(releaseNotes({ version: 'v1.2.0', issues: [] }), /No issue closed by this release\./);
});

test('#387 the simulated local merge carries a key whose pt-BR text is not the English line', async () => {
  const { simulated } = require('../../engine/machine-actions');
  const r = await simulated().mergeLocal({});
  assert.equal(r.skipped, true);
  assert.equal(typeof r.message_key, 'string');
  const pt = I18n.t(r.message_key, null, 'pt-BR');
  assert.notEqual(pt, r.message_key, 'the key exists in the catalog');
  assert.match(pt, /merge local não executado/);
});

test('#387 the release analysis\' "no changelog" finding reads in Portuguese on the Releases screen', async () => {
  const { analyzeReleaseProcess } = require('../../domains/releases/release-analysis');
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rel-387-'));
  try {
    const { findings } = await analyzeReleaseProcess(dir, { tags: [] });
    const f = findings.find((x) => x.id === 'no-changelog');
    assert.ok(f, `a folder without a changelog gets the no-changelog finding: ${findings.map((x) => x.id).join(', ')}`);
    I18n.setLanguage('pt-BR');
    // the key the Releases screen reads (fronts/build/views/releases/releases.js findingText)
    const title = I18n.translated('release_analysis.no_changelog_title', f.title);
    const suggestion = I18n.translated('release_analysis.no_changelog_suggestion_title', f.suggestion.title);
    assert.equal(title, 'Sem changelog: as releases saem sem uma lista escrita das mudanças');
    assert.equal(suggestion, 'Adicionar um changelog ao processo de release');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
