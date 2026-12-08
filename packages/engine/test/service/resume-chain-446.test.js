// #446: a run resumed from `suite` reaches the fix loop (`test`) and renders its prompt, which reads
// `steps.develop.output.files_changed`, even when the run it resumes was itself a resume (its own
// events never finished `develop`: the output was carried in from the run before it).
// Seam: the service's runs:resume channel on a mock fixture shaped like feature's develop → suite → test.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { makeService } = require('./helpers');

// the mock answers the first enum value: the suite is red on every visit, so it goes to `test`
const WORKFLOW = `apiVersion: craftorio/v1
kind: Workflow
metadata:
  name: resume-chain-446
agents:
  a: { provider: claude, model: m, session: ephemeral }
steps:
  - id: develop
    agent: a
    prompt: "implement the change"
    output_schema:
      type: object
      required: [summary, files_changed]
      properties:
        summary: { type: string }
        files_changed: { type: array, items: { type: string } }
  - id: suite
    agent: a
    prompt: "run the suite"
    output_schema: { type: object, required: [status], properties: { status: { type: string, enum: [fail, pass] } } }
    transitions:
      - { when: "output.status == 'fail'", goto: test }
      - { when: "true", goto: end }
  - id: test
    agent: a
    prompt: "Files: {{ steps.develop.output.files_changed | join(', ') }}"
`;

function runToEnd(service, api, channel, opts) {
  const events = [];
  const finished = new Promise((resolve) => {
    const onEvent = (ev) => {
      events.push(ev);
      if (ev.type === 'workflow.finished') { service.events.off('run:event', onEvent); resolve(ev); }
    };
    service.events.on('run:event', onEvent);
  });
  return api[channel](opts).then(async (started) => ({ ...started, events, end: await finished }));
}

// develop's files as the first run's test prompt listed them
const filesLine = (run) => run.events.find((e) => e.type === 'session.message_sent' && e.step_id === 'test')?.prompt.match(/Files: .*/)?.[0];

// a run, a resume of it from suite and (after `between`, given the second run's folder) a resume of that resume
async function chain(t, between = () => {}) {
  const { service, api } = makeService(t);
  fs.writeFileSync(path.join(service.workspace().workflows, 'resume-chain-446.yaml'), WORKFLOW);
  const first = await runToEnd(service, api, 'run:start', { file: 'resume-chain-446.yaml', inputs: {}, mock: true });
  assert.equal(first.end.status, 'success', first.end.error);
  const second = await runToEnd(service, api, 'runs:resume', { runId: first.runId, step: 'suite' });
  assert.equal(second.end.status, 'success', second.end.error);
  between(second.runDir);
  // develop never finished in the second run's own events
  const third = await runToEnd(service, api, 'runs:resume', { runId: second.runId, step: 'suite' });
  assert.equal(third.end.status, 'success', third.end.error);
  return { first, second, third };
}

test('#446 a resume of a resumed run from suite reaches the fix loop with develop\'s output', async (t) => {
  const { first, second, third } = await chain(t);
  assert.match(filesLine(first), /^Files: \S/, 'the mock developer listed files');
  assert.ok(second.events.find((e) => e.type === 'workflow.started').carried_steps.develop, 'the resumed run records what it carried');
  assert.equal(filesLine(third), filesLine(first));
});

test('#446 a resume of a run resumed before carried_steps takes the earlier outputs from the run it resumed', async (t) => {
  const { first, third } = await chain(t, (runDir) => {
    const file = path.join(runDir, 'events.jsonl');
    const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    for (const ev of lines) delete ev.carried_steps;
    fs.writeFileSync(file, `${lines.map((ev) => JSON.stringify(ev)).join('\n')}\n`);
  });
  assert.equal(filesLine(third), filesLine(first));
});
