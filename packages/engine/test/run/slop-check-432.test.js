// #432 acceptance tests (written before the code): a deterministic slop check for the text Craftorio's agents write for
// a person (PR bodies, review replies, issues, summaries, docs). It flags filler openers, "Great question", "I hope this
// helps", emoji, "delve", "robust", "seamless", triple-adjective runs, paragraphs over ~5 lines and a closing summary
// that repeats the body, with the same rules in English and pt-BR ("Ótima pergunta", "Vale ressaltar que"...), and
// passes a clean text. Each hit is pinned to the passage it is about (its `match` is a substring of the text).
// Seam (assumed, the issue names none): packages/engine/domains/writing/slop-check.js exports
//   checkSlop(text, { language }) -> { ok: boolean, score: number, hits: [{ id: string, match: string }] }
// and, after the code, humanTextHits(output, fields) (a step's `human_text` fields, list paths like issues[].body)
// and rewritePrompt(found) (the one rewrite request sent back to the writer).
// The module does not exist before the change: it is loaded inside each test.
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => require('../../domains/writing/slop-check');

const CLEAN_PR_BODY_EN = [
  '## Summary',
  '',
  'The parser now rejects an empty `--task` value and the CLI exits with code 2 (#432).',
  '',
  '## Changes',
  '',
  '- **Parser**: `packages/engine/engine/args.js` returns an error for an empty task.',
  '- **CLI**: `scripts/run.js` prints the error and exits with code 2.',
  '- **Help text**: `--task` is listed as required.',
  '- **Docs**: `docs/features/cli.md` shows the new error.',
  '- **Tests**: 3 new cases in `packages/engine/test/args.test.js`.',
  '- **Fixtures**: 2 scripts in `scripts/` now pass a task.',
  '',
  '## Risks',
  '',
  'Scripts that passed an empty task now fail. I found 2 such calls in `scripts/` and updated them.',
  '',
  'Closes #432',
].join('\n');

const CLEAN_PT_BR = [
  'O parser agora recusa um `--task` vazio e o CLI sai com código 2.',
  '',
  '- **Parser**: `args.js` devolve um erro para tarefa vazia.',
  '- **CLI**: imprime o erro e sai com código 2.',
  '- **Testes**: 3 casos novos em `args.test.js`.',
  '',
  'Risco: scripts que passavam tarefa vazia agora falham; corrigi as 2 chamadas em `scripts/`.',
].join('\n');

const LONG_PARAGRAPH = [
  'The parser reads the task from the command line and checks that it is not empty before the run starts,',
  'then it loads the workflow file, resolves the inputs against their defaults and the values on the command',
  'line, and checks each of them against the schema of the workflow, reporting the first input that fails,',
  'after which it opens the workspace, creates the run folder with its logs and evidence subfolders, writes',
  'the run record, registers the run in the index, starts the first step of the graph and waits for the',
  'provider to answer, retrying twice on a network error and once on a timeout, and finally it writes the',
  'handoff note of the step, updates the run record with the cost of the step and moves on to the next',
  'step of the graph unless a gate stops it, in which case it notifies the owner and waits for an answer.',
].join('\n');

const CLOSING_SUMMARY_EN = [
  'The parser now rejects an empty task.',
  '',
  'The CLI exits with code 2 when the task is empty.',
  '',
  'In summary, the parser now rejects an empty task and the CLI exits with code 2.',
].join('\n');

const CLOSING_SUMMARY_PT = [
  'O parser agora recusa uma tarefa vazia.',
  '',
  'O CLI sai com código 2 quando a tarefa está vazia.',
  '',
  'Em resumo, o parser agora recusa uma tarefa vazia e o CLI sai com código 2.',
].join('\n');

const SLOP_EN = [
  ['"Great question"', 'Great question! The parser rejects an empty task.'],
  ['"I hope this helps"', 'The parser rejects an empty task. I hope this helps!'],
  ['a filler opener', 'Certainly! The parser now rejects an empty task.'],
  ['an emoji', 'The parser now rejects an empty task 🚀'],
  ['"delve"', 'This change lets us delve into the parser errors.'],
  ['"robust"', 'The parser is now robust against empty input.'],
  ['"seamless"', 'The CLI now gives a seamless experience on empty input.'],
  ['a triple-adjective run', 'The new parser is fast, reliable and powerful.'],
  ['a paragraph over ~5 lines', LONG_PARAGRAPH],
  ['a closing summary that repeats the body', CLOSING_SUMMARY_EN],
];

const SLOP_PT = [
  ['"Ótima pergunta"', 'Ótima pergunta! O parser recusa uma tarefa vazia.'],
  ['"Vale ressaltar que"', 'Vale ressaltar que o parser recusa uma tarefa vazia.'],
  ['"É importante destacar"', 'É importante destacar que o parser recusa uma tarefa vazia.'],
  ['"Espero ter ajudado"', 'O parser recusa uma tarefa vazia. Espero ter ajudado!'],
  ['"Certamente!"', 'Certamente! O parser recusa uma tarefa vazia.'],
  ['"de forma robusta"', 'O parser agora trata entradas vazias de forma robusta.'],
  ['"Em resumo," before a repeated summary', CLOSING_SUMMARY_PT],
  ['"de forma eficiente"', 'O parser agora valida a tarefa de forma eficiente.'],
  ['"de forma abrangente"', 'Os testes cobrem o parser de forma abrangente.'],
  ['stacked adverbs', 'O parser agora valida rapidamente e facilmente a tarefa.'],
];

const summary = (r) => JSON.stringify((r.hits || []).map((h) => ({ id: h.id, match: h.match })));

for (const [language, cases] of [['en', SLOP_EN], ['pt-BR', SLOP_PT]]) {
  for (const [name, text] of cases) {
    test(`#432 the slop check flags ${name} (${language}) and pins the hit to its passage`, () => {
      const { checkSlop } = load();
      const r = checkSlop(text, { language });
      assert.equal(r.ok, false, `expected a hit, got ${summary(r)}`);
      assert.ok(Array.isArray(r.hits) && r.hits.length > 0, `hits: ${summary(r)}`);
      for (const h of r.hits) {
        assert.equal(typeof h.id, 'string', `hit id: ${summary(r)}`);
        assert.equal(typeof h.match, 'string', `hit match: ${summary(r)}`);
        assert.ok(h.match.length > 0 && text.includes(h.match), `the hit quotes the text: ${summary(r)}`);
      }
    });
  }
}

test('#432 the slop check passes a clean English PR body (headings, a 6-item list, paths and numbers)', () => {
  const { checkSlop } = load();
  const r = checkSlop(CLEAN_PR_BODY_EN, { language: 'en' });
  assert.equal(r.ok, true, `unexpected hits: ${summary(r)}`);
  assert.deepEqual(summary(r), '[]');
});

test('#432 the slop check passes a clean pt-BR text', () => {
  const { checkSlop } = load();
  const r = checkSlop(CLEAN_PT_BR, { language: 'pt-BR' });
  assert.equal(r.ok, true, `unexpected hits: ${summary(r)}`);
  assert.deepEqual(summary(r), '[]');
});

test('#432 the slop check passes an empty text', () => {
  const { checkSlop } = load();
  const r = checkSlop('', { language: 'en' });
  assert.equal(r.ok, true);
  assert.equal(r.hits.length, 0);
});

test('#432 the slop check ignores words inside code spans and code blocks (it never flags content)', () => {
  const { checkSlop } = load();
  const text = [
    'Renamed `robustParse` to `parseTask` and dropped the `--seamless` flag.',
    '',
    '```js',
    'const robust = delve(seamless);',
    '```',
  ].join('\n');
  const r = checkSlop(text, { language: 'en' });
  assert.equal(r.ok, true, `unexpected hits: ${summary(r)}`);
});

test('#432 the slop check scores a clean text above a sloppy one (a number usable by reviewers)', () => {
  const { checkSlop } = load();
  const clean = checkSlop(CLEAN_PR_BODY_EN, { language: 'en' });
  const sloppy = checkSlop('Great question! This robust, seamless and powerful parser lets us delve deeper 🚀 I hope this helps!', { language: 'en' });
  assert.equal(typeof clean.score, 'number');
  assert.equal(typeof sloppy.score, 'number');
  assert.ok(clean.score > sloppy.score, `clean ${clean.score} > sloppy ${sloppy.score}`);
  assert.ok(sloppy.hits.length >= 4, `several distinct hits: ${summary(sloppy)}`);
});

test('#432 the slop check passes pt-BR verbs that end in -mente (not stacked adverbs)', () => {
  const { checkSlop } = load();
  for (const text of ['Documente e implemente a mudança no parser.', 'Comente e alimente a fila com 3 itens.']) {
    const r = checkSlop(text, { language: 'pt-BR' });
    assert.equal(r.ok, true, `${text}: unexpected hits ${summary(r)}`);
  }
});

test('#432 the slop check passes a single -mente adverb and a plain "robusta" without "de forma"', () => {
  const { checkSlop } = load();
  const r = checkSlop('O parser agora recusa rapidamente uma tarefa vazia. A versão 2 ficou mais robusta nos testes.', { language: 'pt-BR' });
  assert.equal(r.ok, true, `unexpected hits: ${summary(r)}`);
});

test('#432 humanTextHits checks each item of a list field (issues[].body) and names the field', () => {
  const { humanTextHits } = load();
  const output = {
    message: 'Filed 2 issues for the parser.',
    issues: [
      { title: 'Reject an empty task', body: 'The parser accepts an empty `--task` and the run starts with no goal.' },
      { title: 'Exit code on error', body: 'Great question! The CLI exits with 0 on a parser error.' },
    ],
  };
  const found = humanTextHits(output, ['message', 'issues[].body']);
  assert.deepEqual(found.map((f) => f.field), ['issues[].body']);
  assert.deepEqual(found[0].hits.map((h) => h.match), ['Great question']);
});

test('#432 humanTextHits finds nothing in a clean output, a missing field or a non-string value', () => {
  const { humanTextHits } = load();
  assert.deepEqual(humanTextHits({ message: 'Filed 2 issues.' }, ['message', 'summary', 'issues[].body']), []);
  assert.deepEqual(humanTextHits({ issues: 'not a list', message: 3 }, ['issues[].body', 'message']), []);
  assert.deepEqual(humanTextHits(null, ['message']), []);
});

test('#432 the rewrite request quotes each hit with its field and asks to keep every fact', () => {
  const { humanTextHits, rewritePrompt } = load();
  const text = rewritePrompt(humanTextHits({ message: 'Great question! The export is robust.' }, ['message']));
  assert.match(text, /message/);
  assert.match(text, /Great question/);
  assert.match(text, /robust/);
  assert.match(text, /human-writing/);
  assert.match(text, /fact/i);
});

test('#432 the engine\'s fixed review-thread reply passes the slop check and is still recognised as the agent\'s', () => {
  const { checkSlop } = load();
  const { replyText, isAgentReply } = require('../../domains/run/run-pr');
  const commit = '0123456789abcdef0123456789abcdef01234567';
  const text = replyText(commit);
  assert.match(text, /0123456/, 'names the commit');
  assert.match(text, /\bAI agent\b/i, 'says an AI agent wrote it');
  assert.equal(isAgentReply(text), true, 'pull-detail still recognises the reply');
  const r = checkSlop(text, { language: 'en' });
  assert.equal(r.ok, true, `unexpected hits: ${summary(r)}`);
});
