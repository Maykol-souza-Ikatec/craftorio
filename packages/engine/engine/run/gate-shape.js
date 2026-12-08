// @ts-check
// #438: every human gate in one fixed shape, what the card shows in this order:
//   { what, recommend: { option, reason } | null, no_recommendation?, options: [{ id, label, consequence }],
//     before?, details?: string[] }
// what: one line, the fact and the number that matters; recommend: one of the options and why (or
// no_recommendation: what is missing); options: one per button, in button order, each with its consequence;
// before: an action only the person can take outside the buttons; details: one fact per item (evidence,
// logs, the supervisor's reasoning), collapsed on the card.
// checkGateShape is the deterministic check run where a gate opens (run/gates.js requestApproval): line 1
// at most 30 words, a recommendation naming an existing option, one consequence per button, no paragraph
// over 3 lines outside details, the banned filler / hedging of #432 and emoji, and no English sentence in a
// pt-BR gate (a heuristic: paths, branches and commands do not count). buildShape assembles a gate's shape
// from its parts (the step's templates, the supervisor's diagnosis, an engine gate's own texts);
// repairShape rewrites agent text that fails the check once (clipped, moved to details).
// Pure functions: no I18n here, the caller gives the texts in the interface language.

'use strict';

// factsOf: the facts of a text, one rule with the card's (packages/shared/gate-facts.js)
const { factsOf } = require('@craftorio/shared/gate-facts');
const { oneLine } = require('../gate-summary');

const WHAT_MAX_WORDS = 30;
const PARAGRAPH_MAX_LINES = 3;
// the characters of one line of the card, for the paragraph rule
const LINE_CHARS = 100;

// #432: the slop check of every other text a person reads (domains/writing/slop-check.js) uses this list too.
// "Ótima" starts with a non-ASCII letter: \b never matches before it, so a letter lookbehind instead.
const BANNED = [
  /\bI hope this helps\b/i, /\bHope this helps\b/i, /\bGreat question\b/i, /\bAs mentioned (above|earlier|before)\b/i,
  /\bIt is worth noting\b/i, /\bIt's worth noting\b/i, /\bFeel free to\b/i, /\bLet me know if\b/i,
  /\bEspero ter ajudado\b/i, /\bVale ressaltar\b/i, /\bVale lembrar\b/i, /\bComo mencionado (acima|antes|anteriormente)\b/i,
  /\bFico à disposição\b/i, /(?<!\p{L})Ótima pergunta\b/iu,
];
const EMOJI = /\p{Extended_Pictographic}/u;

// the small words that tell the two languages apart (a word both use, like "a", is in neither)
const EN_WORDS = new Set(['the', 'and', 'is', 'are', 'was', 'were', 'of', 'to', 'in', 'on', 'for', 'with', 'because', 'not',
  'this', 'that', 'it', 'be', 'has', 'have', 'from', 'by', 'at', 'an', 'will', 'its', 'then', 'out', 'after', 'before', 'which',
  'when', 'into', 'than', 'only', 'again', 'still', 'could', 'should', 'would', 'did', 'does', 'yet']);
const PT_WORDS = new Set(['de', 'do', 'da', 'dos', 'das', 'em', 'no', 'na', 'nos', 'nas', 'para', 'com', 'não', 'que', 'um', 'uma',
  'os', 'as', 'é', 'foi', 'ao', 'pelo', 'pela', 'sem', 'mais', 'depois', 'antes', 'ainda', 'execução', 'seu', 'sua', 'e', 'ou']);

const str = (s) => String(s ?? '').trim();
const words = (s) => str(s).split(/\s+/).filter(Boolean);
// the lines a text takes on the card: its own lines, each wrapped at LINE_CHARS
const linesOf = (s) => str(s).split(/\r?\n/).filter((l) => l.trim()).reduce((n, l) => n + Math.max(1, Math.ceil(l.trim().length / LINE_CHARS)), 0);

// the words of a text that are prose: no path, branch, command, flag, code, number or URL
function proseWords(text) {
  return str(text).replace(/`[^`]*`/g, ' ').split(/\s+/)
    .map((w) => w.replace(/^[("'«“]+|[)"'»”.,;:!?]+$/g, ''))
    .filter((w) => w && !/[/\\=_@#<>{}[\]|~]|--|\.\w|\d/.test(w))
    .map((w) => w.toLowerCase());
}

// An English sentence of several words (a heuristic): at least 3 English small words, more than Portuguese ones
function englishSentence(text) {
  return str(text).split(/(?<=[.!?])\s+|\r?\n/).some((sentence) => {
    const ws = proseWords(sentence);
    if (ws.length < 4) return false;
    const en = ws.filter((w) => EN_WORDS.has(w)).length;
    const pt = ws.filter((w) => PT_WORDS.has(w)).length;
    return en >= 3 && en > pt;
  });
}

/** True when `text` fits line 1 whole (at most WHAT_MAX_WORDS words): repairShape never clips it. */
function fitsWhat(text) {
  return words(text).length <= WHAT_MAX_WORDS;
}

// the texts of a shape the person reads before Details: [field, text]
function leadTexts(gate) {
  return [
    ['what', gate.what],
    ['recommend', gate.recommend?.reason],
    ['no_recommendation', gate.no_recommendation],
    ...(gate.options || []).map((o) => [`option ${o?.id}`, o?.consequence]),
    ['before', gate.before],
  ].filter(([, t]) => str(t));
}

/**
 * @param {any} gate the shape
 * @param {{ language?: string }} [opts]
 * @returns {{ ok: boolean, problems: { rule: string, message: string }[] }}
 */
function checkGateShape(gate, { language = 'en' } = {}) {
  const problems = [];
  const add = (rule, message) => problems.push({ rule, message });
  const g = gate && typeof gate === 'object' ? gate : {};
  const options = Array.isArray(g.options) ? g.options : [];
  const what = str(g.what);
  if (!what) add('what_missing', 'The gate says nothing about what happened (line 1).');
  else if (words(what).length > WHAT_MAX_WORDS) add('what_too_long', `What happened takes ${words(what).length} words; at most ${WHAT_MAX_WORDS}.`);
  if (g.recommend && typeof g.recommend === 'object') {
    if (!options.some((o) => String(o?.id) === String(g.recommend.option))) add('recommend_unknown_option', `The recommendation names "${g.recommend.option}", not one of the options (${options.map((o) => o?.id).join(', ') || 'none'}).`);
  } else if (!str(g.no_recommendation)) add('recommend_missing', 'No recommendation, and no line saying what is missing to make one.');
  for (const o of options) {
    if (!str(o?.consequence)) add('option_consequence_missing', `The option "${o?.label || o?.id}" does not say what happens next.`);
  }
  for (const [field, text] of [['what', g.what], ['recommend', g.recommend?.reason], ['before', g.before], ...options.map((o) => [`option ${o?.id}`, o?.consequence])]) {
    if (linesOf(text) > PARAGRAPH_MAX_LINES) add('paragraph_too_long', `The ${field} text takes ${linesOf(text)} lines; at most ${PARAGRAPH_MAX_LINES} outside Details.`);
  }
  const all = [...leadTexts(g), ...options.map((o) => [`label ${o?.id}`, o?.label]), ...(Array.isArray(g.details) ? g.details.map((d) => ['details', d]) : [])];
  for (const [field, text] of all) {
    const banned = BANNED.find((re) => re.test(String(text)));
    if (banned) add('banned_pattern', `The ${field} text has filler ("${String(text).match(banned)?.[0]}").`);
    else if (EMOJI.test(String(text))) add('banned_pattern', `The ${field} text has an emoji or a symbol: the card's colour says the status.`);
  }
  if (language === 'pt-BR') {
    for (const [field, text] of leadTexts(g).filter(([f]) => f !== 'before')) {
      if (englishSentence(text)) add('wrong_language', `The ${field} text is in English in a pt-BR gate.`);
    }
  }
  return { ok: problems.length === 0, problems };
}

const clipWords = (s, n) => {
  const ws = words(s);
  return ws.length > n ? `${ws.slice(0, n).join(' ')}…` : str(s);
};
const unbanned = (s) => BANNED.reduce((t, re) => t.replace(new RegExp(`${re.source}[,:.]?\\s*`, re.unicode ? 'giu' : 'gi'), ''), String(s ?? '')).replace(/\p{Extended_Pictographic}️?/gu, '').trim();

// The recommended option, first found of: the supervisor's diagnosis (when it answered), the engine gate's own,
// the step's `recommend:`; each only when it names one of the gate's answers. Null when none does.
function pickRecommend(ids, d, own, recommend) {
  const dRec = d && d.answered !== false && d.recommend && typeof d.recommend === 'object' ? d.recommend : null;
  const candidates = [
    dRec && { option: dRec.option, reason: dRec.reason },
    own?.recommend && { option: own.recommend.option, reason: own.recommend.reason },
    recommend?.answer && { option: recommend.answer, reason: recommend.reason },
  ];
  const hit = candidates.find((c) => c && ids.includes(String(c.option)));
  return hit ? { option: String(hit.option), reason: str(hit.reason) } : null;
}

/**
 * The shape of a gate from its parts. answers: the gate's buttons in order, [{ id, label, help? }]; consequenceOf:
 * the fallback consequence of an answer (from its transition). own: an engine gate's shape ({ what, recommend,
 * no_recommendation, options: [{ id, consequence }], before, details }); diagnosis: the supervisor on call's
 * ({ what, recommend: { option, reason }, options: [{ id, consequence }], details, explanation, user_action,
 * answered }); summary / message: the step's rendered texts; recommend: { answer, reason } from the step's
 * `recommend:` (gate-summary parseRecommend) or null.
 * @param {{ answers: any[], own?: any, diagnosis?: any, summary?: string, message?: string, recommend?: any, consequenceOf?: (id: string) => string, noRecommendation?: string }} parts
 */
function buildShape({ answers, own = null, diagnosis = null, summary = '', message = '', recommend = null, consequenceOf = () => '', noRecommendation = '' }) {
  const ids = answers.map((a) => String(a.id));
  const d = diagnosis && typeof diagnosis === 'object' ? diagnosis : null;
  const consequence = (id, help) => {
    const fromD = (Array.isArray(d?.options) ? d.options : []).find((o) => o && typeof o === 'object' && String(o.id) === id)?.consequence;
    const fromOwn = (own?.options || []).find((o) => String(o.id) === id)?.consequence;
    return str(fromD) || str(fromOwn) || str(help) || str(consequenceOf(id));
  };
  const options = answers.map((a) => ({ id: String(a.id), label: str(a.label) || String(a.id), consequence: consequence(String(a.id), a.help) }));
  const summaryLines = factsOf(summary);
  const messageFacts = factsOf(message);
  const what = str(d?.what) || str(own?.what) || summaryLines[0] || messageFacts[0] || '';
  const rec = pickRecommend(ids, d, own, recommend);
  const none = rec ? '' : str(own?.no_recommendation) || str(recommend?.reason) || str(noRecommendation);
  const details = [
    ...(Array.isArray(own?.details) ? own.details : []),
    ...(Array.isArray(d?.details) ? d.details : []),
    ...(str(d?.explanation) ? [str(d.explanation)] : []),
    ...(own ? [] : [...summaryLines.slice(1), ...messageFacts]),
  ].map(str).filter((t, i, all) => t && t !== what && all.indexOf(t) === i);
  const before = str(d?.user_action) || str(own?.before);
  return {
    what,
    recommend: rec,
    ...(rec ? {} : { no_recommendation: none }),
    options,
    ...(before ? { before } : {}),
    details,
  };
}

/**
 * Agent text that fails the check, rewritten once: what clipped to 30 words (kept in its language: its fact
 * matters more), a long or English paragraph moved to Details (replaced by the fallback text), filler and
 * emoji taken out. The fallbacks are in the interface
 * language: { what, reason, consequence, before }.
 * @param {any} shape
 * @param {{ language?: string, fallback?: { what?: string, reason?: string, consequence?: string, before?: string } }} [opts]
 */
function repairShape(shape, { language = 'en', fallback = {} } = {}) {
  const s = JSON.parse(JSON.stringify(shape));
  const moved = [];
  const pt = language === 'pt-BR';
  const fix = (text, fb, max) => {
    const t = unbanned(text);
    if (pt && englishSentence(t)) { moved.push(t); return str(fb) || oneLine(t, max); }
    if (linesOf(t) > PARAGRAPH_MAX_LINES) { moved.push(t); return oneLine(t, max); }
    return t;
  };
  // line 1 keeps its fact, even in the wrong language: a generic text would leave the person nothing to decide on
  if (s.what) {
    const t = unbanned(s.what);
    if (words(t).length > WHAT_MAX_WORDS) { moved.push(t); s.what = clipWords(t, WHAT_MAX_WORDS); } else s.what = t;
  } else if (fallback.what) s.what = fallback.what;
  if (s.recommend?.reason) s.recommend.reason = fix(s.recommend.reason, fallback.reason, 140);
  if (s.no_recommendation) s.no_recommendation = fix(s.no_recommendation, fallback.reason, 140);
  if (s.before) {
    const t = unbanned(s.before);
    if (linesOf(t) > PARAGRAPH_MAX_LINES) { moved.push(t); s.before = oneLine(t, 280); } else s.before = t;
  }
  s.options = (s.options || []).map((o) => ({ ...o, label: unbanned(o.label) || o.id, consequence: fix(o.consequence, fallback.consequence, 140) || str(fallback.consequence) }));
  // Details never repeats a fact: a duplicate, or a text another item already holds whole, is dropped
  s.details = [...moved, ...(s.details || []).map(unbanned)]
    .filter((t, i, all) => t && all.indexOf(t) === i)
    .filter((t, _, all) => !all.some((o) => o !== t && o.includes(t)));
  return s;
}

/**
 * #438: the stacked-run gates (transitions.js), as requestApproval's argument: `parent_closed` (go on =
 * rebase onto the base) and `restack_conflict` (go on = the agent rebases by hand). Stop is always last.
 * `t` is I18n.t; `message` stays the raw English record of the gate.
 * @param {'parent_closed'|'restack_conflict'} kind
 * @param {{ stepId: string, parent?: string, base?: string, branch?: string, why?: string }} vars
 * @param {(key: string, vars?: any) => string} t
 */
function stackedGate(kind, { stepId, parent = '', base = '', branch = '', why = '' }, t) {
  const closed = kind === 'parent_closed';
  const go = closed ? 'rebase_onto_base' : 'continue';
  const vars = { parent, base, branch };
  const message = closed
    ? `The parent PR/MR ${parent} was closed without merging: this stacked run does not go on on its branch (${branch}).\n\nRebase onto ${base} (its PR/MR then targets ${base}), or stop the run (its branch keeps the work).`
    : `This stacked run could not rebase its branch onto the new commits of ${branch} (${parent}): ${why}\n\nContinue to let the agent rebase it by hand, or stop the run (its branch keeps the work).`;
  const choices = [{ id: go, label: closed ? t('engine.parent_closed_rebase', vars) : t('engine.restack_conflict_continue') }, { id: 'stop', label: t('engine.gate_stop_label') }];
  return { id: `${stepId}:${kind}`, raw: true, message, choices, shape: stackedGateShape(kind, go, vars, why, t) };
}

function stackedGateShape(kind, go, { parent, base, branch }, why, t) {
  const closed = kind === 'parent_closed';
  const vars = { parent, base, branch };
  return {
    what: t(`engine.${kind}_what`, vars),
    recommend: { option: go, reason: t(`engine.${kind}_recommend`, vars) },
    options: [
      { id: go, consequence: t(`engine.${kind}_${closed ? 'rebase' : 'continue'}_help`, vars) },
      { id: 'stop', consequence: t('engine.gate_stop_help') },
    ],
    // git's error is its own text: Details
    details: closed ? [`${branch} → ${base}`] : [parent, why].filter(Boolean),
  };
}

module.exports = {
  BANNED,
  buildShape,
  checkGateShape,
  EMOJI,
  englishSentence,
  factsOf,
  fitsWhat,
  linesOf,
  proseWords,
  repairShape,
  stackedGate,
};
