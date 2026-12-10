// #438 (acceptance tests, written before the code): every human gate has one fixed shape, checked by
// packages/engine/engine/run/gate-shape.js. The contract these tests assume:
//
//   checkGateShape(gate, { language }) → { ok: boolean, problems: [{ rule: string, message: string }] }
//     language: 'en' | 'pt-BR'
//     gate: {
//       what: string,                                    one line, at most 30 words
//       recommend: { option: string, reason: string } | null,   option: one of options[].id
//       no_recommendation?: string,                      what is missing, when recommend is null
//       options: [{ id, label, consequence }],           one per button, in button order
//       before?: string,                                 "Before answering: …" (an action outside the buttons)
//       details?: string[],                              one fact per item (exempt from the length rules)
//     }
//   rule ids: what_missing, what_too_long (> 30 words), recommend_missing (no recommend and no
//   no_recommendation), recommend_unknown_option, option_consequence_missing, paragraph_too_long (what,
//   the recommend's reason, a consequence or before longer than 3 lines; details exempt), banned_pattern
//   (filler / hedging of #432, emoji), wrong_language (an English sentence of several words in a pt-BR gate).
//
// Fixtures: packages/engine/test/fixtures/gates/<name>.before.json and <name>.after.json, each
// { "language": "en" | "pt-BR", "gate": <checkGateShape input> }: the 11 real gates of the issue, before
// (fails the check) and after (passes it).
//
// The module is loaded inside each test: it does not exist before the change.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const load = () => require('../../engine/run/gate-shape.js');
const FIXTURES = path.join(__dirname, '..', 'fixtures', 'gates');

const check = (gate, language = 'en') => load().checkGateShape(gate, { language });
const rules = (res) => res.problems.map((p) => p.rule);

// a gate in the fixed shape, in English: what, one recommendation, one line per button, before, details
const englishGate = () => ({
  what: 'The tests failed twice on the same check after the fix round.',
  recommend: { option: 'retry', reason: 'the failure is in the test environment, not in the change.' },
  options: [
    { id: 'go_on', label: 'Go on', consequence: 'the run moves to the code review with the failing check.' },
    { id: 'retry', label: 'Retry', consequence: 'the tester runs the suite again on the same branch.' },
    { id: 'stop', label: 'Stop the run', consequence: 'the run ends and the branch keeps the work.' },
  ],
  before: 'Stop the process that holds port 3000.',
  details: ['Failing check: auth.spec.js', 'Rounds: 2 of 3', 'Port 3000 held by node (pid 4120)'],
});

// the same shape in Portuguese
const portugueseGate = () => ({
  what: 'A revisão de código pediu mudanças em dois arquivos.',
  recommend: { option: 'changes', reason: 'os dois pontos são pequenos e o desenvolvedor já tem o contexto.' },
  options: [
    { id: 'approve', label: 'Aprovar', consequence: 'segue para o merge sem as mudanças.' },
    { id: 'changes', label: 'Pedir mudanças', consequence: 'volta ao desenvolvedor com os pontos da revisão.' },
    { id: 'stop', label: 'Parar a execução', consequence: 'a execução termina e o branch fica para retomar.' },
  ],
  details: ['Arquivo: packages/engine/engine/run/gates.js', 'Rodada 2 de 3'],
});

const words = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');

// ---- checkGateShape -------------------------------------------------------------------------------

test('#438 checkGateShape: an English gate in the fixed shape passes with no problems', () => {
  const res = check(englishGate());
  assert.deepEqual(rules(res), []);
  assert.equal(res.ok, true);
});

test('#438 checkGateShape: a pt-BR gate in the fixed shape passes with no problems', () => {
  const res = check(portugueseGate(), 'pt-BR');
  assert.deepEqual(rules(res), []);
  assert.equal(res.ok, true);
});

test('#438 checkGateShape: every problem names its rule and says what is wrong', () => {
  const res = check({ ...englishGate(), what: '' });
  assert.equal(res.problems.length > 0, true);
  assert.equal(res.problems.every((p) => typeof p.rule === 'string' && typeof p.message === 'string' && p.message.trim() !== ''), true);
});

test('#438 checkGateShape: a gate without what fails with what_missing', () => {
  const res = check({ ...englishGate(), what: '' });
  assert.equal(res.ok, false);
  assert.equal(rules(res).includes('what_missing'), true);
});

test('#438 checkGateShape: a what of 31 words fails with what_too_long', () => {
  const res = check({ ...englishGate(), what: words(31) });
  assert.equal(res.ok, false);
  assert.equal(rules(res).includes('what_too_long'), true);
});

test('#438 checkGateShape: a what of exactly 30 words is not too long', () => {
  const res = check({ ...englishGate(), what: words(30) });
  assert.equal(rules(res).includes('what_too_long'), false);
});

test('#438 checkGateShape: no recommend and no no_recommendation fails with recommend_missing', () => {
  const res = check({ ...englishGate(), recommend: null });
  assert.equal(res.ok, false);
  assert.equal(rules(res).includes('recommend_missing'), true);
});

test('#438 checkGateShape: "No recommendation" with what is missing passes without a recommend', () => {
  const res = check({ ...englishGate(), recommend: null, no_recommendation: 'the build log was not saved, so the cause is unknown.' });
  assert.deepEqual(rules(res), []);
  assert.equal(res.ok, true);
});

test('#438 checkGateShape: a recommend naming an option the gate does not have fails with recommend_unknown_option', () => {
  const res = check({ ...englishGate(), recommend: { option: 'merge', reason: 'the checks are green.' } });
  assert.equal(res.ok, false);
  assert.equal(rules(res).includes('recommend_unknown_option'), true);
});

test('#438 checkGateShape: an option without a consequence fails with option_consequence_missing', () => {
  const g = englishGate();
  g.options[1] = { id: 'retry', label: 'Retry', consequence: '' };
  const res = check(g);
  assert.equal(res.ok, false);
  assert.equal(rules(res).includes('option_consequence_missing'), true);
});

test('#438 checkGateShape: a "before" text of 4 lines fails with paragraph_too_long', () => {
  const res = check({ ...englishGate(), before: 'Stop the server.\nDelete the lock file.\nPull the base branch.\nOpen the project again.' });
  assert.equal(res.ok, false);
  assert.equal(rules(res).includes('paragraph_too_long'), true);
});

test('#438 checkGateShape: a consequence of 4 lines fails with paragraph_too_long', () => {
  const g = englishGate();
  g.options[0] = { ...g.options[0], consequence: 'The run moves on.\nThe reviewer reads it.\nThe check stays red.\nThe PR waits.' };
  const res = check(g);
  assert.equal(res.ok, false);
  assert.equal(rules(res).includes('paragraph_too_long'), true);
});

test('#438 checkGateShape: a recommend reason of 4 lines fails with paragraph_too_long', () => {
  const res = check({ ...englishGate(), recommend: { option: 'retry', reason: 'The port is busy.\nThe suite cannot start.\nThe change is fine.\nA retry fixes it.' } });
  assert.equal(res.ok, false);
  assert.equal(rules(res).includes('paragraph_too_long'), true);
});

test('#438 checkGateShape: details are exempt from the length rules (a long fact list passes)', () => {
  const details = Array.from({ length: 8 }, (_, i) => `Fact ${i + 1}: ${words(40)}`);
  const res = check({ ...englishGate(), details });
  assert.deepEqual(rules(res), []);
});

for (const phrase of ['I hope this helps', 'Great question', 'As mentioned above', 'It is worth noting']) {
  test(`#438 checkGateShape: the English filler "${phrase}" fails with banned_pattern`, () => {
    const res = check({ ...englishGate(), recommend: { option: 'retry', reason: `${phrase}, the failure is in the environment.` } });
    assert.equal(res.ok, false);
    assert.equal(rules(res).includes('banned_pattern'), true);
  });
}

for (const phrase of ['Espero ter ajudado', 'Vale ressaltar', 'Como mencionado acima', 'Ótima pergunta']) {
  test(`#438 checkGateShape: the pt-BR filler "${phrase}" fails with banned_pattern`, () => {
    const res = check({ ...portugueseGate(), what: `${phrase}: a revisão pediu mudanças em dois arquivos.` }, 'pt-BR');
    assert.equal(res.ok, false);
    assert.equal(rules(res).includes('banned_pattern'), true);
  });
}

test('#438 checkGateShape: an emoji in the gate fails with banned_pattern', () => {
  const res = check({ ...englishGate(), what: 'The tests failed twice on the same check 🚨' });
  assert.equal(res.ok, false);
  assert.equal(rules(res).includes('banned_pattern'), true);
});

// #432: the banned list moved to domains/writing/slop-check.js ("Ótima" needs a unicode letter boundary)
test('#432 repairShape: the shared banned list still strips "Ótima pergunta" from a pt-BR gate', () => {
  const g = { ...portugueseGate(), what: 'Ótima pergunta! A revisão pediu mudanças em dois arquivos.' };
  const s = load().repairShape(g, { language: 'pt-BR' });
  assert.equal(/Ótima pergunta/i.test(s.what), false, s.what);
  assert.match(s.what, /A revisão pediu mudanças em dois arquivos/);
  assert.equal(check(s, 'pt-BR').problems.some((p) => p.rule === 'banned_pattern'), false);
});

test('#438 checkGateShape: an English sentence in a pt-BR gate fails with wrong_language', () => {
  const res = check({ ...portugueseGate(), what: 'The build failed because the lockfile is out of date.' }, 'pt-BR');
  assert.equal(res.ok, false);
  assert.equal(rules(res).includes('wrong_language'), true);
});

test('#438 checkGateShape: file paths, branch names and commands in a pt-BR gate are not a wrong language', () => {
  const g = portugueseGate();
  g.what = 'O build falhou em packages/engine/engine/run/gates.js no branch feat/438-gates.';
  g.details = ['Comando: npm test -- --test-concurrency=4', 'Branch: feat/438-gates'];
  const res = check(g, 'pt-BR');
  assert.equal(rules(res).includes('wrong_language'), false);
});

test('#438 checkGateShape: the same English text in an English gate is not a wrong language', () => {
  const res = check({ ...englishGate(), what: 'The build failed because the lockfile is out of date.' }, 'en');
  assert.equal(rules(res).includes('wrong_language'), false);
});

// ---- the 11 real gates of the issue, before and after ---------------------------------------------

// { name, before, after } per pair; a clear failure (not a crash at load) when the folder is missing
function pairs() {
  assert.equal(fs.existsSync(FIXTURES), true, `the fixtures folder ${path.relative(path.join(__dirname, '..', '..', '..'), FIXTURES)} is missing: add the 11 real before/after gate pairs (<name>.before.json, <name>.after.json)`);
  const files = fs.readdirSync(FIXTURES);
  const names = [...new Set(files.filter((f) => /\.(before|after)\.json$/.test(f)).map((f) => f.replace(/\.(before|after)\.json$/, '')))].sort();
  const read = (f) => JSON.parse(fs.readFileSync(path.join(FIXTURES, f), 'utf8'));
  return names.map((name) => ({
    name,
    before: files.includes(`${name}.before.json`) ? read(`${name}.before.json`) : null,
    after: files.includes(`${name}.after.json`) ? read(`${name}.after.json`) : null,
  }));
}

test('#438 fixtures: at least 11 complete before/after pairs of real gates', () => {
  const all = pairs();
  const incomplete = all.filter((p) => !p.before || !p.after).map((p) => p.name);
  assert.deepEqual(incomplete, [], 'every gate has both its before and its after file');
  assert.equal(all.length >= 11, true, `${all.length} pairs`);
});

test('#438 fixtures: every fixture names its language (en or pt-BR) and a gate', () => {
  const wrong = pairs().flatMap((p) => [['before', p.before], ['after', p.after]]
    .filter(([, f]) => f && (!['en', 'pt-BR'].includes(f.language) || !f.gate || typeof f.gate !== 'object'))
    .map(([kind]) => `${p.name}.${kind}`));
  assert.deepEqual(wrong, []);
});

test('#438 fixtures: every "after" gate passes checkGateShape with no problems', () => {
  const failing = pairs().filter((p) => p.after).map((p) => ({ name: p.name, rules: rules(check(p.after.gate, p.after.language)) }))
    .filter((r) => r.rules.length).map((r) => `${r.name}: ${r.rules.join(', ')}`);
  assert.deepEqual(failing, []);
});

test('#438 fixtures: every "before" gate fails checkGateShape', () => {
  const passing = pairs().filter((p) => p.before && check(p.before.gate, p.before.language).ok).map((p) => p.name);
  assert.deepEqual(passing, []);
});
