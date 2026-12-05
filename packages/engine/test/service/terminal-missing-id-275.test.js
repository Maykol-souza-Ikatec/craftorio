// #275 (acceptance tests, written before the code): a terminal that follows or resumes a session
// never builds anything from a missing session id. The orchestrator's Terminal opened a file named
// `undefined.txt`: a name was built from `undefined`.
// - term:open { kind: 'live' | 'cli' | 'cli-resume' } with no session id (undefined, null, '') is
//   refused with a client error (status 400) that names the session id, instead of a lookup or a path;
// - service.terminalSpec(runId, sessionId, mode) (what session:terminal, the ↗ external window, runs)
//   refuses it the same way;
// - a log terminal with neither `path` nor a session id is a client error too;
// - the orchestrator's live terminal (sessionId 'orchestrator') follows the run's events.jsonl and
//   never shows or creates anything named `undefined`.
// Seams: the service's api (test/service/helpers.js makeService) and service.terminalSpec; the run
// folder is written by hand, as test/service/log-terminal-465.test.js does.
// Assumption: the client error is the service's usual one (common.js clientError: status 400).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { makeService } = require('./helpers');

const RUN_ID = '20261205-120000-abcd2750';

function runFolder(service, runId = RUN_ID) {
  const runDir = path.join(service.workspace().runs, runId);
  fs.mkdirSync(path.join(runDir, 'logs'), { recursive: true });
  fs.mkdirSync(path.join(runDir, 'sessions'), { recursive: true });
  const ts = new Date().toISOString();
  // the engine's own orchestrator session (packages/engine/engine/run/sessions.js: id 'orchestrator', provider 'engine')
  const orchestrator = {
    id: 'orchestrator', agent: 'orchestrator', provider: 'engine', model: 'engine', effort: null, parent_id: null, step_id: null, turns: 0,
    tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 }, cost_usd: 0, status: 'active', provider_session_id: null, cwd: null,
  };
  const events = [
    { type: 'workflow.started', ts, run_id: runId, workflow: 'fixture-service', mock: true, steps: [] },
    { type: 'session.opened', ts, run_id: runId, session_id: 'orchestrator', session: orchestrator },
  ];
  fs.writeFileSync(path.join(runDir, 'events.jsonl'), events.map((e) => `${JSON.stringify(e)}\n`).join(''));
  return { runId, runDir };
}

function termOutput(service) {
  const byId = new Map();
  service.events.on('term:data', ({ id, data }) => byId.set(id, (byId.get(id) || '') + String(data)));
  return (id) => byId.get(id) || '';
}

async function until(fn, what, timeoutMs = 4000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (fn()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  assert.fail(`timed out waiting for ${what}`);
}

// every file or folder named undefined* under these folders (recursively, shallow enough for a run folder)
function undefinedEntries(...dirs) {
  const found = [];
  const walk = (dir, depth) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (/^undefined/i.test(e.name)) found.push(path.join(dir, e.name));
      if (e.isDirectory() && depth > 0 && e.name !== 'node_modules' && e.name !== '.git') walk(path.join(dir, e.name), depth - 1);
    }
  };
  for (const d of dirs) walk(d, 3);
  return found;
}

const isMissingSessionError = (e) => e?.status === 400 && /session/i.test(String(e.message)) && !/undefined\.txt/.test(String(e.message));

test('#275 term:open refuses a live, cli or cli-resume terminal with no session id: a client error naming the session id', async (t) => {
  const { service, api } = makeService(t);
  const { runId } = runFolder(service);
  for (const kind of ['live', 'cli', 'cli-resume']) {
    for (const sessionId of [undefined, null, '']) {
      assert.throws(() => api['term:open']({ kind, runId, sessionId, cols: 80, rows: 24 }), isMissingSessionError, `${kind} with sessionId ${JSON.stringify(sessionId)}`);
    }
  }
});

test('#275 term:open with no kind and no session id is refused with a client error, never followed as "undefined"', async (t) => {
  const { service, api } = makeService(t);
  const { runId } = runFolder(service);
  assert.throws(() => api['term:open']({ runId, cols: 80, rows: 24 }), isMissingSessionError);
});

test('#275 terminalSpec (the ↗ external window) refuses a missing session id with a client error', (t) => {
  const { service } = makeService(t);
  const { runId } = runFolder(service);
  for (const mode of ['live', 'cli']) {
    for (const sessionId of [undefined, null, '']) {
      assert.throws(() => service.terminalSpec(runId, sessionId, mode), isMissingSessionError, `${mode} with sessionId ${JSON.stringify(sessionId)}`);
    }
  }
});

test('#275 a log terminal with neither a path nor a session id is a client error', async (t) => {
  const { service, api } = makeService(t);
  const { runId } = runFolder(service);
  assert.throws(() => api['term:open']({ kind: 'log', runId, cols: 80, rows: 24 }), (e) => e?.status === 400);
  assert.throws(() => service.terminalSpec(runId, undefined, 'log'), (e) => e?.status === 400);
});

const isMissingProjectError = (e) => e?.status === 400 && /project/i.test(String(e.message));

test('#275 a base-check terminal with no project is a client error naming the project, in term:open and terminalSpec', async (t) => {
  const { service, api } = makeService(t);
  const { runId } = runFolder(service);
  for (const projectId of [undefined, null, '']) {
    assert.throws(() => api['term:open']({ kind: 'base-check', projectId, cols: 80, rows: 24 }), isMissingProjectError, `term:open projectId ${JSON.stringify(projectId)}`);
    assert.throws(() => api['term:open']({ kind: 'base-check', runId, sessionId: projectId, cols: 80, rows: 24 }), isMissingProjectError, `term:open sessionId ${JSON.stringify(projectId)}`);
    assert.throws(() => service.terminalSpec(runId, projectId, 'base-check'), isMissingProjectError, `terminalSpec ${JSON.stringify(projectId)}`);
  }
  assert.deepEqual(undefinedEntries(service.workspace().root), [], 'nothing named undefined* in the workspace');
});

test('#275 a refused terminal creates no file named undefined* in the run, the workspace or the current folder', async (t) => {
  const { service, api } = makeService(t);
  const { runId } = runFolder(service);
  const before = undefinedEntries(process.cwd());
  for (const kind of ['live', 'cli', 'cli-resume', 'log', undefined]) {
    try { api['term:open']({ kind, runId, cols: 80, rows: 24 }); } catch { /* refused */ }
    try { service.terminalSpec(runId, undefined, kind || 'live'); } catch { /* refused */ }
  }
  assert.deepEqual(undefinedEntries(service.workspace().root), [], 'nothing named undefined* in the workspace');
  assert.deepEqual(undefinedEntries(process.cwd()).filter((f) => !before.includes(f)), [], 'nothing named undefined* added to the current folder');
});

test('#275 the orchestrator\'s live terminal follows the run\'s events.jsonl, never a file named undefined', async (t) => {
  const { service, api } = makeService(t);
  const { runId, runDir } = runFolder(service);
  const output = termOutput(service);
  const opened = api['term:open']({ kind: 'live', runId, sessionId: 'orchestrator', cols: 80, rows: 24 });
  assert.equal(typeof opened?.id, 'string', 'a terminal was opened');
  t.after(() => { try { api['term:kill']({ id: opened.id }); } catch { /* gone */ } });
  await until(() => output(opened.id).includes('events.jsonl'), `the orchestrator log followed (got ${JSON.stringify(output(opened.id))})`);
  assert.equal(/undefined/.test(output(opened.id)), false, `no "undefined" in the terminal: ${JSON.stringify(output(opened.id))}`);
  assert.equal(/undefined/.test(String(opened.title ?? '')), false, `title: ${opened.title}`);
  assert.deepEqual(undefinedEntries(runDir), []);
});
