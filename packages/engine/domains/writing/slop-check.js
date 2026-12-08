// @ts-check
// #432: the deterministic "AI slop" check for the text an agent writes for a person (PR bodies, review replies,
// issues, run summaries, docs), the check side of skills/human-writing (the rules) and skills/clarity-score (the
// reviewers' slop score). checkSlop(text) -> { ok, score, hits: [{ id, match }] } flags:
//   filler (BANNED, the one list of banned phrases; engine/run/gate-shape.js checks gates with it too),
//   filler_opener ("Certainly!", "Certamente!"), pt_filler ("É importante destacar"), inflated ("delve", "robust",
//   "seamless", "de forma robusta"), stacked_adverbs ("rapidamente e facilmente"), emoji, triple_adjective
//   ("fast, reliable and powerful"), long_paragraph (a prose paragraph over 5 lines of 100 characters) and
//   closing_summary ("In summary," / "Em resumo," opening a last paragraph that repeats the body).
// The same rules run in English and pt-BR whatever the language (a pt-BR text quoting English filler is still slop).
// Code is never checked: fenced blocks and `code spans` are blanked first, keeping every offset, so each hit's
// `match` quotes the original text (the passage a reviewer's note is pinned to). score: 100 minus 15 per hit.
// humanTextHits finds the hits in a step's output fields (`human_text`, workflow.js runs it once per turn and
// sends the hits back to the writer once, rewritePrompt); pure functions, no I18n.

'use strict';

// #432: the banned phrases, the emoji test and the two text measures live here, the bottom layer (a utility,
// scripts/layers.js); engine/run/gate-shape.js (#438) takes them from here: one list for gates and every other text.
// "Ótima" starts with a non-ASCII letter: \b never matches before it, so a letter lookbehind instead.
const BANNED = [
  /\bI hope this helps\b/i, /\bHope this helps\b/i, /\bGreat question\b/i, /\bAs mentioned (above|earlier|before)\b/i,
  /\bIt is worth noting\b/i, /\bIt's worth noting\b/i, /\bFeel free to\b/i, /\bLet me know if\b/i,
  /\bEspero ter ajudado\b/i, /\bVale ressaltar\b/i, /\bVale lembrar\b/i, /\bComo mencionado (acima|antes|anteriormente)\b/i,
  /\bFico à disposição\b/i, /(?<!\p{L})Ótima pergunta\b/iu,
];
const EMOJI = /\p{Extended_Pictographic}/u;
// the characters of one line (a gate card, a PR body read on screen), for the paragraph rules
const LINE_CHARS = 100;

/** @param {unknown} s */
const str = (s) => String(s ?? '').trim();
/**
 * The lines a text takes: its own lines, each wrapped at LINE_CHARS
 * @param {unknown} s
 */
const linesOf = (s) => str(s).split(/\r?\n/).filter((l) => l.trim()).reduce((n, l) => n + Math.max(1, Math.ceil(l.trim().length / LINE_CHARS)), 0);

/**
 * The words of a text that are prose: no path, branch, command, flag, code, number or URL
 * @param {unknown} text
 * @returns {string[]}
 */
function proseWords(text) {
  return str(text).replace(/`[^`]*`/g, ' ').split(/\s+/)
    .map((w) => w.replace(/^[("'«“]+|[)"'»”.,;:!?]+$/g, ''))
    .filter((w) => w && !/[/\\=_@#<>{}[\]|~]|--|\.\w|\d/.test(w))
    .map((w) => w.toLowerCase());
}

const PARAGRAPH_MAX_LINES = 5;
const HIT_PENALTY = 15;
// a letter before or after, so "robust" never matches inside "robusta" and accented words have their boundary
const W = (source) => `(?<!\\p{L})(?:${source})(?!\\p{L})`;
const ADJECTIVES = [
  'fast', 'reliable', 'powerful', 'robust', 'seamless', 'scalable', 'efficient', 'flexible', 'intuitive', 'elegant',
  'modern', 'secure', 'comprehensive', 'innovative', 'maintainable', 'performant', 'lightweight', 'user-friendly',
  'cutting-edge', 'rápid[oa]', 'confiável', 'poderos[oa]', 'robust[oa]', 'eficiente', 'escalável', 'flexível',
  'intuitiv[oa]', 'elegante', 'modern[oa]', 'segur[oa]', 'abrangente', 'inovador[a]?', 'lev[e]',
].join('|');

// a pt-BR -mente adverb: an adjective's stem (rapida-, facil-, feliz-, simples-, regular-, eficiente-, breve-)
// plus "mente"; imperative verbs (documente, implemente, alimente) have another stem ending and stay out
const ADVERB = '\\p{L}{2,}(?:[aáãlzsr]|[ntvrcdg]e)mente';

const PATTERNS = [
  ...BANNED.map((re) => ({ id: 'filler', re })),
  { id: 'filler_opener', re: new RegExp(`${W('Certainly|Absolutely|Of course|Sure thing|Certamente|Com certeza|Claro que sim')}!`, 'iu') },
  { id: 'pt_filler', re: new RegExp(W('É importante (?:destacar|ressaltar|notar|mencionar)|Cabe (?:destacar|ressaltar)|Vale (?:destacar|mencionar)'), 'iu') },
  { id: 'inflated', re: /\b(?:delv(?:e|es|ed|ing)|robust(?:ly|ness)?|seamless(?:ly)?|cutting-edge|game-chang(?:er|ing))\b/i },
  { id: 'inflated', re: new RegExp(W('de (?:forma|maneira) (?:robusta|eficiente|abrangente|eficaz|transparente|perfeita)'), 'iu') },
  { id: 'stacked_adverbs', re: new RegExp(W(`${ADVERB},? (?:e )?${ADVERB}`), 'iu') },
  { id: 'triple_adjective', re: new RegExp(W(`(?:${ADJECTIVES}), (?:${ADJECTIVES}),? (?:and|or|e|ou) (?:${ADJECTIVES})`), 'iu') },
  { id: 'emoji', re: EMOJI },
];
const SUMMARY_LEAD = new RegExp(`^${W('In summary|In conclusion|To sum up|To summarize|In short|Em resumo|Em suma|Resumindo|Concluindo|Em conclusão')}`, 'iu');
// a line that is not prose: a list item, a heading, a table row, a quote
const NOT_PROSE = /^\s*(?:[-*+]\s|\d+[.)]\s|#|\||>)/;

const blank = (s) => s.replace(/[^\n]/g, ' ');

// The text with its code blanked (same length, same offsets): fenced blocks and what is between two runs of
// backticks in a line; an unpaired run keeps its text. Line by line, no backtracking (agents write the text).
function maskCode(text) {
  let fence = null;
  return text.split('\n').map((line) => {
    const mark = /^ {0,3}(```|~~~)/.exec(line)?.[1];
    if (fence) { if (mark === fence) fence = null; return blank(line); }
    if (mark) { fence = mark; return blank(line); }
    const runs = [...line.matchAll(/`+/g)];
    let out = line;
    for (let i = 0; i + 1 < runs.length; i += 2) {
      const from = runs[i].index;
      const to = runs[i + 1].index + runs[i + 1][0].length;
      out = out.slice(0, from) + blank(out.slice(from, to)) + out.slice(to);
    }
    return out;
  }).join('\n');
}

/**
 * The paragraphs of the (masked) text: runs of non-blank lines, each { start (offset of its first line), lines }
 * @param {string} masked
 * @returns {{ start: number, lines: string[] }[]}
 */
function paragraphsOf(masked) {
  /** @type {{ start: number, lines: string[] }[]} */
  const out = [];
  let offset = 0;
  /** @type {{ start: number, lines: string[] } | null} */
  let cur = null;
  for (const line of masked.split('\n')) {
    if (line.trim()) {
      if (!cur) out.push(cur = { start: offset, lines: [] });
      cur.lines.push(line);
    } else cur = null;
    offset += line.length + 1;
  }
  return out;
}

/**
 * @param {string} text
 * @param {{ language?: string }} [_opts] the reader's language: the same rules run in both (#432)
 * @returns {{ ok: boolean, score: number, hits: { id: string, match: string }[] }}
 */
function checkSlop(text, _opts = {}) {
  const src = String(text ?? '').replace(/\r\n/g, '\n');
  const masked = maskCode(src);
  const found = []; // { id, from, to }
  const add = (id, from, to) => {
    if (to > from && !found.some((h) => from >= h.from && to <= h.to)) found.push({ id, from, to });
  };
  for (const { id, re } of PATTERNS) {
    for (const m of masked.matchAll(new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`))) add(id, m.index, m.index + m[0].length);
  }
  const paragraphs = paragraphsOf(masked);
  const firstLine = (p) => {
    const line = p.lines[0];
    const lead = line.length - line.trimStart().length;
    return [p.start + lead, p.start + line.trimEnd().length];
  };
  for (const p of paragraphs) {
    const prose = p.lines.filter((l) => !NOT_PROSE.test(l));
    // one line joined: hand-wrapped prose counts by its length, not by its line breaks
    if (prose.length === p.lines.length && linesOf(prose.join(' ')) > PARAGRAPH_MAX_LINES) add('long_paragraph', ...firstLine(p));
  }
  const last = paragraphs[paragraphs.length - 1];
  if (paragraphs.length > 1 && SUMMARY_LEAD.test(last.lines[0].trim())) {
    const body = new Set(paragraphs.slice(0, -1).flatMap((p) => proseWords(p.lines.join(' '))));
    const said = proseWords(last.lines.join(' ')).filter((w) => w.length > 3);
    if (said.length && said.filter((w) => body.has(w)).length / said.length >= 0.5) add('closing_summary', ...firstLine(last));
  }
  const hits = found.sort((a, b) => a.from - b.from).map((h) => ({ id: h.id, match: src.slice(h.from, h.to) }));
  return { ok: hits.length === 0, score: Math.max(0, 100 - HIT_PENALTY * hits.length), hits };
}

// The strings at a field path of an output: `body`, `issues[].body` (each item), `text` (a text answer)
function valuesAt(value, field) {
  let cur = [value];
  for (const part of String(field).split('.')) {
    const many = part.endsWith('[]');
    const key = many ? part.slice(0, -2) : part;
    cur = cur.flatMap((v) => {
      const next = v && typeof v === 'object' ? v[key] : undefined;
      return many ? (Array.isArray(next) ? next : []) : [next];
    });
  }
  return cur.filter((v) => typeof v === 'string' && v.trim());
}

/**
 * The slop hits in the fields a person reads of a step's output (the step's `human_text`).
 * @param {any} output
 * @param {string[]} fields
 * @param {{ language?: string }} [opts]
 * @returns {{ field: string, hits: { id: string, match: string }[] }[]}
 */
function humanTextHits(output, fields, opts = {}) {
  const out = [];
  for (const field of Array.isArray(fields) ? fields : []) {
    for (const v of valuesAt(output, field)) {
      const r = checkSlop(v, opts);
      if (!r.ok) out.push({ field, hits: r.hits });
    }
  }
  return out;
}

// The follow-up that sends the hits back to the writer (once): rewrite the passages, keep every fact
function rewritePrompt(found) {
  const lines = found.flatMap(({ field, hits }) => hits.map((h) => `- ${field}: ${h.id}: "${h.match.length > 160 ? `${h.match.slice(0, 160)}…` : h.match}"`));
  return 'The text a person reads in your answer has AI slop (the human-writing skill):\n'
    + `${lines.join('\n')}\n`
    + 'Rewrite those passages following human-writing: cut the padding, keep every fact (numbers, paths, decisions, risks). '
    + 'Reply again with your whole answer in the same format.';
}

module.exports = {
  BANNED,
  checkSlop,
  EMOJI,
  humanTextHits,
  linesOf,
  maskCode,
  proseWords,
  rewritePrompt,
};
