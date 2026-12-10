// #206: the run chat no longer flickers while a run is live. Through the whole page
// (agent-chat-page-harness.js, a real mini DOM), as run-chat-uniform-201.test.js: a live run fed through
// api.runEvents, then api.onEvent; the nodes read from #rc-messages and #rc-typing.
// What is checked:
// - an event that does not change a message leaves its node alone (same node);
// - a changed message is updated in place: its frame (the .rc-m root) and its avatar's drawing stay the same
//   nodes, an open <details> / an expanded log stays open;
// - DOM writes wait for the animation frame: a burst of events writes nothing before the frame, the final
//   content after it (requestAnimationFrame is a queue the test flushes);
// - the typing line keeps each agent's line and robot, only its label changes with its state;
// - the folded orchestrator events message appends its new line: the message, its <details> and the lines
//   already there stay the same nodes.
// Nodes are compared with `===` and only the boolean goes to assert (never a DOM node).
// Date.now is fixed in the page: an orchestrator message's elapsed time is part of its markup.
const test = require('node:test');
const assert = require('node:assert/strict');
const { textOf } = require('@craftorio/ui-kit/test/mini-dom');
const { loadPage, settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');
const I18n = require('@craftorio/shared/i18n.js');

const RUN = '20261201-120000-flk00206';
const T0 = Date.parse('2026-12-01T12:00:00.000Z');
const at = (s) => new Date(T0 + s * 1000).toISOString();
const NOW = T0 + 600 * 1000;

// a controllable requestAnimationFrame: callbacks wait in a queue until the test flushes it
function installFrames(win) {
  let next = 0;
  const queue = new Map();
  win.requestAnimationFrame = (fn) => { next += 1; queue.set(next, fn); return next; };
  win.cancelAnimationFrame = (id) => { queue.delete(id); };
  return {
    pending: () => queue.size,
    // one frame: the callbacks queued so far (a callback that asks for another frame waits for the next one)
    frame() {
      const due = [...queue.entries()];
      queue.clear();
      for (const [, fn] of due) fn(NOW);
    },
    // every frame until nothing waits
    flush() { for (let i = 0; i < 10 && queue.size; i++) this.frame(); },
  };
}

let seq = 0;
const ev = (o) => ({ seq: ++seq, run_id: RUN, ...o });

const START = () => [
  ev({ type: 'workflow.started', ts: at(0), workflow: 'feature', file: 'feature.yaml', inputs: { task: 'Stop the flicker' }, mock: true }),
];
// two transitions: one folded events message, the last top-level message
const TRANSITIONS = () => [
  ev({ type: 'step.transition', ts: at(1), from: 'plan', to: 'develop', when: 'true' }),
  ev({ type: 'step.transition', ts: at(2), from: 'develop', to: 'suite', when: 'true' }),
];
// a suite running: the orchestrator's live message (#795)
const SUITE = () => [
  ev({ type: 'step.started', ts: at(3), step_id: 'suite', visit: 1, iteration: 1, step_type: 'suite', agent: null }),
  ev({ type: 'step.log', ts: at(3), step_id: 'suite', path: 'logs/suite-1.log', command: 'npm test' }),
  ev({ type: 'log', ts: at(4), level: 'info', message: 'suite: npm test (round 1, timeout 30 min, log logs/suite-1.log)' }),
];
// the developer at work (the typing line)
const DEVELOPER = () => [
  ev({ type: 'session.opened', ts: at(5), session_id: 's1', session: { agent: 'developer', provider: 'mock', model: 'claude-opus-5-5' } }),
  ev({ type: 'step.started', ts: at(5), step_id: 'develop', agent: 'developer' }),
];
// a gate with its summary card (#213): its long message in a <details>
const GATE = () => [
  ev({ type: 'step.started', ts: at(6), step_id: 'approve', agent: 'human' }),
  ev({ type: 'approval.requested', ts: at(7), approval_id: 'a1', step_id: 'approve', message: 'The long message of the gate.', brief: { headline: 'Approve the change?', body: 'The suite passed.' } }),
];

async function openChat(events) {
  I18n.setLanguage('en');
  const page = await loadPage({ api: { runEvents: async () => events, listRuns: async () => ({ runs: [] }) } });
  page.run(`Date.now = () => ${NOW}`);
  const frames = installFrames(page.sandbox);
  page.sandbox.openRunChat({ runId: RUN, workflow: 'feature', running: true });
  await settle(20);
  frames.flush();
  const box = page.$('#rc-messages');
  assert.ok(box, 'the run chat is in the page');
  // an event from the engine; `flush: false` leaves the frame pending
  const emit = async (o, { flush = true } = {}) => {
    for (const fn of page.handlers.onEvent || []) fn({ run_id: RUN, seq: ++seq, ...o });
    await settle(2);
    if (flush) frames.flush();
  };
  return { page, box, emit, frames };
}
test.afterEach(() => I18n.setLanguage('en'));

const suiteMessage = (box) => box.querySelector('[data-testid="runchat-orchestrator-message"][data-step="suite"]');
const avatarDrawing = (msg) => msg.querySelector(':scope > .rc-av')?.firstElementChild || null;

test('#206 an event that does not change a message leaves its node untouched (the same node)', async () => {
  const { box, emit } = await openChat([...START(), ...SUITE()]);
  const before = suiteMessage(box);
  assert.ok(before, 'the suite\'s orchestrator message');
  const html = before.outerHTML;
  // the memory guard reports, nothing recovered: the message says the same
  await emit({ type: 'memory.hold', ts: at(8), step_id: 'suite', recovered: false });
  const after = suiteMessage(box);
  assert.equal(after.outerHTML === html, true, 'the message reads the same');
  assert.equal(after === before, true, 'the unchanged message is not redrawn: its node is the same');
});

test('#206 a usage-only or context-only event of a working agent redraws no message (every node stays)', async () => {
  const { page, box, emit } = await openChat([...START(), ...TRANSITIONS(), ...DEVELOPER()]);
  await emit({ type: 'session.message_sent', ts: at(9), session_id: 's1', turn: 1, step_id: 'develop' });
  const nodes = [...box.querySelectorAll('*')];
  const typing = [...page.$('#rc-typing').querySelectorAll('*')];
  assert.ok(nodes.length > 0 && typing.length > 0, 'messages and the typing line are drawn');
  await emit({ type: 'session.stream', ts: at(10), session_id: 's1', turn: 1, item: { kind: 'usage', usage: { input: 1200, output: 80 }, costUsd: 0 } });
  await emit({ type: 'session.stream', ts: at(11), session_id: 's1', turn: 1, item: { kind: 'context', tokens: 42000 } });
  const now = [...box.querySelectorAll('*')];
  assert.equal(now.length, nodes.length, 'no node added or removed');
  assert.equal(now.every((n, i) => n === nodes[i]), true, 'every node of the messages (the events message too) is the same');
  const typingNow = [...page.$('#rc-typing').querySelectorAll('*')];
  assert.equal(typingNow.length === typing.length && typingNow.every((n, i) => n === typing[i]), true, 'the typing line is the same');
});

test('#206 a live orchestrator message grows in place: the same frame and avatar drawing, its log stays expanded', async () => {
  const { box, emit } = await openChat([...START(), ...SUITE()]);
  const frame = suiteMessage(box);
  const drawing = avatarDrawing(frame);
  assert.ok(drawing, 'the orchestrator\'s avatar drawing');
  frame.querySelector('[data-testid="runchat-orchestrator-log-toggle"]').click();
  await settle(5);
  await emit({ type: 'log', ts: at(20), level: 'info', kind: 'progress', step_id: 'suite', message: 'suite: 120 tests passed so far' });
  const msg = suiteMessage(box);
  assert.match(textOf(msg), /120 tests passed so far/, 'the new line is in the message');
  assert.equal(msg === frame, true, 'the frame (the message\'s root) is the same node');
  assert.equal(avatarDrawing(msg) === drawing, true, 'the avatar\'s drawing is the same node, never drawn again');
  assert.equal(msg.querySelector('[data-testid="runchat-orchestrator-log-toggle"]').getAttribute('aria-expanded'), 'true');
  assert.equal(msg.querySelector('[data-testid="runchat-orchestrator-log-tail"]').hidden, false, 'the expanded log stays expanded');
});

test('#206 an answered gate changes in place: its pill says Answered, its frame and avatar stay, its open Details stays open', async () => {
  const { box, emit } = await openChat([...START(), ...GATE()]);
  const frame = box.querySelector('.rc-gate');
  const drawing = avatarDrawing(frame);
  assert.ok(drawing, 'the question\'s avatar drawing');
  const details = frame.querySelector('details.run-gate-full');
  assert.ok(details, 'the gate\'s summary card keeps its long message in Details');
  details.open = true;
  await emit({ type: 'approval.resolved', ts: at(30), approval_id: 'a1', step_id: 'approve', choice: true });
  const gate = box.querySelector('.rc-gate');
  assert.equal(gate.querySelector('[data-testid="run-chat-gate-state"]')?.getAttribute('data-state'), 'answered', 'the header\'s pill changed');
  assert.equal(gate === frame, true, 'the frame is the same node');
  assert.equal(avatarDrawing(gate) === drawing, true, 'the avatar\'s drawing is the same node');
  assert.equal(gate.querySelector('details.run-gate-full')?.open, true, 'the Details the owner opened stays open');
});

test('#206 a burst of 50 events writes nothing before the animation frame, then the final content in it', async () => {
  const { box, emit, frames } = await openChat([...START(), ...SUITE()]);
  const msg = suiteMessage(box);
  const html = msg.outerHTML;
  const all = box.innerHTML;
  for (let i = 1; i <= 50; i++) await emit({ type: 'log', ts: at(40 + i), level: 'info', kind: 'progress', step_id: 'suite', message: `suite: note ${i} of 50` }, { flush: false });
  assert.equal(box.innerHTML === all, true, 'nothing is written to the messages before the frame');
  assert.equal(suiteMessage(box) === msg && msg.outerHTML === html, true, 'the message waits for the frame');
  assert.equal(frames.pending() >= 1, true, 'a frame is asked for');
  frames.frame();
  const now = suiteMessage(box);
  assert.match(textOf(now), /note 50 of 50/, 'one frame draws the last state');
});

test('#206 the typing line keeps the agent\'s line and robot: a state change (thinking, tool, writing) only changes its label', async () => {
  const { page, emit } = await openChat([...START(), ...DEVELOPER()]);
  await emit({ type: 'session.message_sent', ts: at(50), session_id: 's1', turn: 1, step_id: 'develop' });
  const typing = page.$('#rc-typing');
  const line = typing.querySelector('.duo-typing');
  assert.ok(line, 'the developer\'s typing line');
  const robot = line.querySelector('.duo-robot');
  const drawing = robot?.firstElementChild;
  assert.ok(drawing, 'the robot is drawn once');
  assert.match(textOf(line), /is thinking/);
  const same = () => {
    const l = typing.querySelector('.duo-typing');
    return l === line && l.querySelector('.duo-robot') === robot && robot.firstElementChild === drawing;
  };
  await emit({ type: 'session.stream', ts: at(51), session_id: 's1', turn: 1, item: { kind: 'tool_call', name: 'Bash', input: { command: 'npm test' } } });
  assert.match(textOf(typing.querySelector('.duo-typing')), /is using a tool/, 'the label follows the state');
  assert.equal(same(), true, 'a tool call: the same line, the same robot');
  await emit({ type: 'session.stream', ts: at(52), session_id: 's1', turn: 1, item: { kind: 'text', text: 'Done.' } });
  assert.match(textOf(typing.querySelector('.duo-typing')), /is writing/);
  assert.equal(same(), true, 'writing: the same line, the same robot');
  // a second agent starts: the first one's line stays
  await emit({ type: 'session.opened', ts: at(53), session_id: 's2', session: { agent: 'reviewer', provider: 'mock', model: 'claude-opus-5-5' } });
  await emit({ type: 'session.message_sent', ts: at(54), session_id: 's2', turn: 1, step_id: 'review' });
  assert.equal(typing.querySelectorAll('.duo-typing').length, 2, 'both agents at work');
  assert.equal(same(), true, 'another agent starting does not draw the first one again');
});

test('#206 the orchestrator events message appends a new line: the message, its Details and its lines stay the same nodes', async () => {
  const { box, emit } = await openChat([...START(), ...TRANSITIONS()]);
  const msg = box.querySelector(':scope > .rc-events-msg');
  assert.ok(msg, 'the folded events message');
  const details = msg.querySelector('[data-testid="run-chat-events"]');
  const rows = [...msg.querySelectorAll('.rc-events-body > .rc-sys')];
  assert.equal(rows.length, 2);
  await emit({ type: 'step.transition', ts: at(60), from: 'suite', to: 'review', when: 'true' });
  const now = box.querySelector(':scope > .rc-events-msg');
  const nowRows = [...now.querySelectorAll('.rc-events-body > .rc-sys')];
  assert.equal(nowRows.length, 3, 'the new line joined the message');
  assert.match(textOf(nowRows[2]), /suite → review/, 'appended at the end');
  assert.match(textOf(now.querySelector('.rc-events-last')), /suite → review/, 'the message shows the last line');
  assert.match(textOf(now.querySelector('[data-testid="run-chat-events"] summary')), /3 events/);
  assert.equal(nowRows[0] === rows[0] && nowRows[1] === rows[1], true, 'the lines already there are the same nodes');
  assert.equal(now === msg, true, 'the events message is the same node, not rebuilt');
  assert.equal(now.querySelector('[data-testid="run-chat-events"]') === details, true, 'its Details is the same node');
});
