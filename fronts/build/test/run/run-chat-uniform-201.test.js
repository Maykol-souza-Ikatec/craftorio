// #201: every message of the run chat in one mould (the owner's Claude Design proposal of 2026-11-29,
// https://claude.ai/artifact/QH63FtMSYzpBavXTEcNo22): an avatar column and a bubble of the same width, the header
// the author's name · chips · state · time, each message said by someone: an agent (its robot), the orchestrator
// (the 3D view's console, Robots.speaker('orchestrator')), a question for you (the gate's person, amber, "?") or
// you (the same person, blue). Through the whole page (test/agent-chat-page-harness.js), as
// run-chat-redesign.test.js: a live run fed through api.runEvents and then api.onEvent, the markup read from
// #rc-messages. The kept behaviours: the gate's choices, the folded orchestrator lines (open across redraws), the
// typing line (now in the interface language), the end's Resume.
const test = require('node:test');
const assert = require('node:assert/strict');
const { textOf } = require('@craftorio/ui-kit/test/mini-dom');
const { loadPage, settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');
const I18n = require('@craftorio/shared/i18n.js');

const RUN = '20261130-120000-uni00201';
const T0 = Date.parse('2026-11-30T12:00:00.000Z');
const at = (s) => new Date(T0 + s * 1000).toISOString();
const CHOICES = [{ id: 'take_major', label: 'Take the major upgrade' }, { id: 'accept_risk', label: 'Accept the risk' }];

// a run that: starts (with two inputs), has the developer answer, moves on (two transitions), runs a failing
// suite, switches an account, then waits at a gate
function events() {
  let seq = 0;
  const ev = (o) => ({ seq: ++seq, run_id: RUN, ...o });
  return [
    ev({ type: 'workflow.started', ts: at(0), workflow: 'security', file: 'security.yaml', inputs: { task: 'Fix the finding of next', package: 'next', fixed_version: '15.5.28' }, mock: true }),
    ev({ type: 'session.opened', ts: at(1), session_id: 's1', session: { agent: 'developer', provider: 'mock', model: 'claude-opus-5-5' } }),
    ev({ type: 'step.started', ts: at(1), step_id: 'try_major', agent: 'developer' }),
    ev({ type: 'session.message_sent', ts: at(2), session_id: 's1', turn: 1, step_id: 'try_major' }),
    ev({ type: 'session.message_received', ts: at(60), session_id: 's1', turn: 1, step_id: 'try_major', text: 'Upgraded next to 15.5.28.', cost_usd: 0, duration_ms: 58000 }),
    ev({ type: 'step.finished', ts: at(60), step_id: 'try_major' }),
    ev({ type: 'step.transition', ts: at(61), from: 'try_major', to: 'major_tests', when: 'true' }),
    ev({ type: 'step.started', ts: at(61), step_id: 'major_tests', visit: 1, iteration: 1, step_type: 'suite', agent: null }),
    ev({ type: 'step.log', ts: at(61), step_id: 'major_tests', path: 'logs/major_tests-1.log', command: 'npm test' }),
    ev({ type: 'log', ts: at(62), level: 'info', message: 'suite: npm test (round 1, timeout 30 min, log logs/major_tests-1.log)' }),
    ev({ type: 'log', ts: at(180), level: 'warn', kind: 'suite', step_id: 'major_tests', status: 'fail', failures: 2, message: 'major_tests: The suite failed in round 1 (`npm test`): 2 failing tests. Log: logs/major_tests-1.log' }),
    ev({ type: 'step.finished', ts: at(180), step_id: 'major_tests', visit: 1, iteration: 1, duration_ms: 119000, output: { kind: 'suite', status: 'fail', round: 1, scope: 'full', command: 'npm test', log: 'logs/major_tests-1.log', exit_code: 1, duration_ms: 118000, passed: 40, failed: 2, failures: [{ test: 'renews the cookie', file: 'app/api/session.test.ts' }], preexisting: [] } }),
    ev({ type: 'step.transition', ts: at(181), from: 'major_tests', to: 'major_gate', when: 'true' }),
    ev({ type: 'agent.account_switch', ts: at(182), agent: 'developer', step_id: 'try_major', from: 'personal', to: 'work', reason: 'usage limit' }),
    ev({ type: 'step.started', ts: at(183), step_id: 'major_gate', agent: 'human' }),
    ev({ type: 'approval.requested', ts: at(184), approval_id: 'a1', step_id: 'major_gate', message: 'Only a major upgrade of next fixes the finding.', choices: CHOICES }),
  ];
}

async function openChat({ lang = 'en' } = {}) {
  I18n.setLanguage(lang);
  const page = await loadPage({ api: { runEvents: async () => events(), listRuns: async () => ({ runs: [] }) } });
  page.sandbox.__lang = lang;
  page.run('I18n.setLanguage(__lang)');
  page.sandbox.openRunChat({ runId: RUN, workflow: 'security', running: true });
  await settle(20);
  const box = page.$('#rc-messages');
  assert.ok(box, 'the run chat is in the page');
  const emit = async (o) => { for (const fn of page.handlers.onEvent || []) fn({ run_id: RUN, ...o }); await settle(5); };
  return { page, box, emit };
}
test.afterEach(() => I18n.setLanguage('en'));

const messages = (box) => box.querySelectorAll(':scope > .rc-m');
const header = (m) => m.querySelector('.rc-h');

test('#201 every top-level message is the mould: an avatar column, a bubble, the author\'s name and the time in its header', async () => {
  const { box } = await openChat();
  const all = messages(box);
  assert.ok(all.length >= 6, `the start, the turn, the events, the suite, the warning and the gate (${all.length})`);
  for (const m of all) {
    const who = m.getAttribute('data-speaker');
    assert.ok(['agent', 'orchestrator', 'ask', 'you', 'supervisor'].includes(who), `an author: ${who}`);
    assert.ok(m.querySelector(':scope > .rc-av, :scope > .rc-who'), `${who}: the avatar column`);
    assert.ok(m.querySelector(':scope > .rc-b'), `${who}: the bubble`);
    assert.ok(header(m).querySelector('.rc-author'), `${who}: the author's name`);
    assert.ok(header(m).querySelector('time'), `${who}: the time`);
  }
  // nothing left in today's shapes: no centred orchestrator card, no dashed strip, no right-aligned reply
  assert.equal(box.querySelector('.duo-note, .duo-msg, :scope > .rc-sys, :scope > details'), null);
});

test('#201 the authors: the run\'s request is yours, the turn the agent\'s, the lines and the suite the orchestrator\'s, the gate a question for you', async () => {
  const { box } = await openChat();
  const start = box.querySelector('[data-testid="run-chat-start"]');
  assert.equal(start.getAttribute('data-speaker'), 'you');
  assert.match(textOf(header(start)), /You/);
  assert.match(textOf(start.querySelector('.rc-more summary')), /Inputs \(2\)/);
  assert.equal(box.querySelector('[data-testid="run-chat-turn"]').getAttribute('data-speaker'), 'agent');
  const suite = box.querySelector('[data-testid="runchat-orchestrator-message"]');
  assert.equal(suite.getAttribute('data-speaker'), 'orchestrator');
  assert.match(textOf(header(suite)), /Orchestrator/);
  const gate = box.querySelector('.rc-gate');
  assert.equal(gate.getAttribute('data-speaker'), 'ask');
  assert.match(textOf(header(gate)), /Question for you/);
});

test('#201 the orchestrator and the people get their drawings (Robots.speaker), not an agent\'s robot', async () => {
  const { box } = await openChat();
  for (const sel of ['[data-testid="runchat-orchestrator-message"]', '.rc-gate', '[data-testid="run-chat-start"]']) {
    const av = box.querySelector(`${sel} > .rc-av`);
    assert.ok(av, `${sel}: its avatar`);
    assert.match(av.innerHTML, /<svg[^>]*viewBox=/i, `${sel}: an SVG drawing`);
  }
  assert.match(box.querySelector('.rc-gate > .rc-av').innerHTML, />\?<\/text>/, 'the question\'s person holds a "?"');
  assert.match(box.querySelector('[data-testid="run-chat-start"] > .rc-av').innerHTML, /M9 24 L16 32 L28 13/, 'yours holds the check mark');
});

test('#201 the orchestrator\'s lines fold into its message: the step chip, the last line with its target in the accent, "▸ N events"', async () => {
  const { box } = await openChat();
  const msgs = box.querySelectorAll('.rc-events-msg');
  assert.ok(msgs.length >= 1);
  const m = msgs[msgs.length - 1];
  assert.equal(m.getAttribute('data-speaker'), 'orchestrator');
  assert.match(textOf(m.querySelector('.rc-step')), /major_tests|Major/i, 'the step of the last line (its source)');
  const last = m.querySelector('.rc-events-last');
  assert.match(textOf(last), /major_tests → major_gate/);
  assert.match(textOf(last.querySelector('.to')), /→ major_gate/);
  assert.match(textOf(m.querySelector('[data-testid="run-chat-events"] summary')), /\d+ events?/);
});

test('#201 an opened events message stays open when new events redraw the chat', async () => {
  const { box, emit } = await openChat();
  const first = box.querySelector('[data-testid="run-chat-events"]');
  first.open = true;
  first.ontoggle?.();
  await emit({ type: 'step.transition', ts: at(185), from: 'major_gate', to: 'final_check', when: 'true', seq: 100 });
  assert.equal(box.querySelector('[data-testid="run-chat-events"]').open, true);
});

test('#201 a failed suite is the orchestrator\'s message with a red border (fail), its pill, elapsed time and "▸ Show log"', async () => {
  const { box } = await openChat();
  const suite = box.querySelector('[data-testid="runchat-orchestrator-message"]');
  assert.match(suite.getAttribute('class'), /\bfail\b/);
  assert.match(textOf(suite.querySelector('.rc-orch-cmd')), /\$ npm test/);
  assert.ok(header(suite).querySelector('.pill-failed'));
  const toggle = suite.querySelector('[data-testid="runchat-orchestrator-log-toggle"]');
  assert.match(toggle.getAttribute('class'), /rc-toggle/);
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
});

test('#201 a warning (an account switch) is said by the orchestrator, with the amber border and the Warning pill', async () => {
  const { box } = await openChat();
  const w = box.querySelector('[data-testid="run-chat-account-switch"]');
  assert.equal(w.getAttribute('data-speaker'), 'orchestrator');
  assert.match(w.getAttribute('class'), /\bwarn\b/);
  assert.match(textOf(header(w).querySelector('.pill')), /Warning/);
  assert.match(textOf(w.querySelector('.rc-txt')), /moved to work/);
});

test('#201 a gate waiting for you is framed (waiting), says "Waiting for you" and keeps its choices; answered, it says "Answered" and your answer follows in the mould', async () => {
  const { box, emit } = await openChat();
  let gate = box.querySelector('.rc-gate');
  assert.match(gate.getAttribute('class'), /\bwaiting\b/);
  assert.equal(gate.querySelector('[data-testid="run-chat-gate-state"]').getAttribute('data-state'), 'waiting');
  assert.match(textOf(gate.querySelector('[data-testid="run-chat-gate-state"]')), /Waiting for you/);
  const buttons = gate.querySelectorAll('button[data-choice]');
  assert.equal(buttons.length, 2);
  assert.deepEqual(buttons.map((b) => b.disabled), [false, false], 'the choices answer the gate, as before');
  await emit({ type: 'approval.resolved', ts: at(240), approval_id: 'a1', step_id: 'major_gate', choice: 'take_major', seq: 101 });
  gate = box.querySelector('.rc-gate');
  assert.doesNotMatch(gate.getAttribute('class'), /\bwaiting\b/);
  assert.match(textOf(gate.querySelector('[data-testid="run-chat-gate-state"]')), /Answered/);
  const reply = box.querySelector('[data-testid="run-chat-reply"]');
  assert.equal(reply.getAttribute('data-speaker'), 'you');
  assert.match(reply.getAttribute('class'), /rc-m\b/, 'on the left, in the same mould as the gate');
  assert.match(textOf(reply.querySelector('.rc-txt.strong')), /Take the major upgrade/);
});

test('#201 the end of the run is the orchestrator\'s: green border and Done, the cost · duration, Resume from step… as a plain button', async () => {
  const { box, emit } = await openChat();
  await emit({ type: 'workflow.finished', ts: at(300), status: 'success', summary: { cost_usd: 0, duration_ms: 300000 }, seq: 102 });
  const end = box.querySelector('[data-testid="run-chat-finished"]');
  assert.equal(end.getAttribute('data-speaker'), 'orchestrator');
  assert.match(end.getAttribute('class'), /\bok\b/);
  assert.match(textOf(header(end)), /Done/);
  assert.match(textOf(header(end)), /5m 00s/);
  assert.match(textOf(end.querySelector('.rc-txt')), /The run finished\./);
  assert.match(end.querySelector('[data-resume]').getAttribute('class'), /^btn sm$/);
});

test('#201 the typing line is in the interface language: "<Agent> está pensando… (step)" in pt-BR', async () => {
  const { page, emit } = await openChat({ lang: 'pt-BR' });
  await emit({ type: 'session.message_sent', ts: at(250), session_id: 's1', turn: 2, step_id: 'try_major', seq: 103 });
  const typing = textOf(page.$('#rc-typing'));
  assert.match(typing, /está pensando…/);
  assert.doesNotMatch(typing, /is thinking/);
});

test('#201 pt-BR: the question is "Pergunta para você", waiting "Esperando você", the warning "Aviso"', async () => {
  const { box } = await openChat({ lang: 'pt-BR' });
  const gate = box.querySelector('.rc-gate');
  assert.match(textOf(header(gate)), /Pergunta para você/);
  assert.match(textOf(header(gate)), /Esperando você/);
  assert.match(textOf(header(box.querySelector('[data-testid="run-chat-account-switch"]'))), /Aviso/);
});

test('#201 Robots.speaker: the orchestrator\'s console and the people as in the proposal\'s drawings', () => {
  const sandbox = { window: {} };
  require('vm').runInNewContext(require('fs').readFileSync(require.resolve('@craftorio/ui-kit/robots.js'), 'utf8'), sandbox);
  const { speaker } = sandbox.window.Robots;
  const orch = speaker('orchestrator');
  assert.match(orch, /viewBox="-98\.6 -148 237\.04 275"/, 'the console, framed as in the proposal');
  for (const c of ['#3DDC97', '#FFB020', '#6EA8FF', '#090c14']) assert.ok(orch.includes(c), `the console's ${c}`);
  const ask = speaker('ask');
  const you = speaker('you');
  for (const svg of [ask, you]) assert.match(svg, /viewBox="-62\.74 -214 148 148"/, 'the person cut at the chest, in a square');
  assert.ok(ask.includes('#E0A93B') && ask.includes('>?</text>'), 'the question: amber shirt and "?"');
  assert.ok(you.includes('#4F7CC9') && you.includes('M9 24 L16 32 L28 13'), 'you: blue shirt and the check mark');
});
