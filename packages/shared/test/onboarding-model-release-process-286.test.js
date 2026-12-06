// #286: the release process found (release-analysis.js) as the wizard's analysis step and the Releases screen's
// "Release process" card say it. Seam: OnboardingModel.releaseProcessLines(found) → { flow: label key, pieces:
// [label key, parts][] }, each part a value or a { key } the interface translates; every key exists in the English
// catalog (packages/shared/i18n/en.json).
const test = require('node:test');
const assert = require('node:assert/strict');
const EN = require('../i18n/en.json');

const load = () => require('../onboarding-model');
// [label key, parts as strings ("key:<k>" for a translated part)]
const rows = (lines) => lines.pieces.map(([label, parts]) => [label, parts.map((p) => (typeof p === 'string' ? p : `key:${p.key}`))]);
const keysIn = (lines) => [lines.flow, ...lines.pieces.flatMap(([label, parts]) => [label, ...parts.filter((p) => typeof p !== 'string').map((p) => p.key)])];

test('#286 releaseProcessLines: an rc → stable process on GitHub, built on tags, by a release tool, signed', () => {
  const found = { flow: 'rc-stable', pieces: { ci: 'github', ciOnTag: true, versioning: 'semantic-release', changelog: 'CHANGELOG.md', signing: true, tagger: 'tool' } };
  const lines = load().releaseProcessLines(found);
  assert.equal(lines.flow, 'onboarding.choice_release_rc_stable');
  assert.deepEqual(rows(lines), [
    ['onboarding.release_process_ci', ['github', 'key:onboarding.release_process_on_tag']],
    ['onboarding.release_process_versioning', ['semantic-release']],
    ['onboarding.release_process_changelog', ['CHANGELOG.md']],
    ['onboarding.release_process_tagger', ['key:onboarding.release_process_tagger_tool']],
    ['onboarding.release_process_signing', ['key:onboarding.release_process_signed']],
  ]);
  for (const k of keysIn(lines)) assert.equal(typeof EN[k], 'string', `${k} in en.json`);
});

test('#286 releaseProcessLines: a manual process says Manual, none for what is missing, tagged by a person', () => {
  const found = { flow: 'manual', pieces: { ci: null, ciOnTag: false, versioning: 'manual', changelog: null, signing: false, tagger: 'person' } };
  const lines = load().releaseProcessLines(found);
  assert.equal(lines.flow, 'onboarding.release_process_manual');
  assert.equal(EN[lines.flow], 'Manual');
  assert.deepEqual(rows(lines), [
    ['onboarding.release_process_ci', ['key:onboarding.release_process_none']],
    ['onboarding.release_process_versioning', ['manual']],
    ['onboarding.release_process_changelog', ['key:onboarding.release_process_none']],
    ['onboarding.release_process_tagger', ['key:onboarding.release_process_tagger_person']],
    ['onboarding.release_process_signing', ['key:onboarding.release_process_none']],
  ]);
  for (const k of keysIn(lines)) assert.equal(typeof EN[k], 'string', `${k} in en.json`);
});

test('#286 releaseProcessLines: a CI that publishes (per merge) is the tagger "CI"; nothing found reads as Manual', () => {
  const M = load();
  const perMerge = M.releaseProcessLines({ flow: 'per-merge', pieces: { ci: 'gitlab', ciOnTag: false, versioning: 'manual', changelog: null, signing: false, tagger: 'ci' } });
  assert.equal(perMerge.flow, 'onboarding.choice_release_per_merge');
  assert.deepEqual(rows(perMerge)[0], ['onboarding.release_process_ci', ['gitlab']], 'no "builds on tag" without a tag job');
  assert.deepEqual(rows(perMerge)[3], ['onboarding.release_process_tagger', ['key:onboarding.release_process_tagger_ci']]);
  assert.equal(M.releaseProcessLines(null).flow, 'onboarding.release_process_manual');
});
