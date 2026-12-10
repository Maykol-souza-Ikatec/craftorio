'use strict';

// #224 internals of the release_notes step (packages/engine/engine/run/release-steps.js): the issues' real
// titles over the commit's subject, the last release_version output whatever its id, and the notes
// writer's turn (a real run only) with its fallback to the draft.

const test = require('node:test');
const assert = require('node:assert');
const { methods } = require('../../domains/releases/release-steps');

const product = { id: 'app', folder: '.', changelog: ['CHANGELOG.md', 'CHANGELOG.pt-BR.md'] };

function fakeRun({ simulated = true, steps, agentText = null } = {}) {
  const logs = [];
  const writes = [];
  const prompts = [];
  return {
    ...methods,
    logs, writes, prompts,
    ctx: { steps },
    worktree: '/x',
    machine: {
      simulated,
      writeReleaseNotes: async (o) => {
        writes.push(o);
        return { files: [{ file: 'CHANGELOG.md', section: o.sections?.['CHANGELOG.md'] || '## [1.5.0] - d\n' }], written: !simulated, commit: null, reason: 'ok' };
      },
    },
    emitEvent: (_kind, e) => logs.push(e),
    sendToAgent: async (agent, prompt) => {
      prompts.push({ agent, prompt });
      if (agentText instanceof Error) throw agentText;
      return { text: agentText };
    },
  };
}

// productOf reads the repository's manifest: point the step at a folder that declares the product
const path = require('path');
const fs = require('fs');
const os = require('os');
const made = [];
test.after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
function repo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rn224-'));
  made.push(dir);
  fs.mkdirSync(path.join(dir, '.craftorio'));
  fs.writeFileSync(path.join(dir, '.craftorio', 'project.yaml'), 'products:\n  - id: app\n    folder: .\n    tag_prefix: v\n    version_command: node v.js\n    changelog: [CHANGELOG.md, CHANGELOG.pt-BR.md]\n');
  fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"x","version":"1.4.0"}');
  return dir;
}

const versionOut = { kind: 'release_version', product: 'app', from: '1.4.0', to: '1.5.0', previous_version: 'v1.4.0', merged: [{ number: 215, title: 'register the lab screens' }, { number: 216, title: 'other' }], changesets: [] };

test('the issues take their real titles from `titles`, the commit subject only when missing', async () => {
  const dir = repo();
  const run = fakeRun({ steps: { cut: { output: versionOut } } });
  await run.runReleaseNotesStep({ id: 'notes', dir, titles: '#215 Lab screens in the shell\n' });
  assert.deepStrictEqual(run.writes[0].issues.map((i) => i.title), ['Lab screens in the shell', 'other']);
  assert.ok(!run.logs.some((l) => l.level === 'warn'), 'a renamed version step is found');
});

test('no release_version output: a warning, and the step is skipped', async () => {
  const run = fakeRun({ steps: {} });
  const out = await run.runReleaseNotesStep({ id: 'notes' });
  assert.strictEqual(out.status, 'skipped');
  assert.ok(run.logs.some((l) => l.level === 'warn' && /release_version/.test(l.message)));
});

test('a simulation calls no model; a real run gives the agent the drafts and writes its sections', async () => {
  const dir = repo();
  const sim = fakeRun({ steps: { version: { output: versionOut } } });
  await sim.runReleaseNotesStep({ id: 'notes', dir, agent: 'notes_writer' });
  assert.strictEqual(sim.prompts.length, 0);

  const section = '## [1.5.0] - d\n\n> The lab screens arrive.\n';
  const real = fakeRun({ simulated: false, steps: { version: { output: versionOut } }, agentText: `ok\n\`\`\`json\n${JSON.stringify({ sections: { 'CHANGELOG.md': section } })}\n\`\`\`` });
  await real.runReleaseNotesStep({ id: 'notes', dir, agent: 'notes_writer' });
  assert.strictEqual(real.prompts.length, 1);
  assert.match(real.prompts[0].prompt, /CHANGELOG\.pt-BR\.md/);
  assert.deepStrictEqual(real.writes[0].sections, { 'CHANGELOG.md': section });
});

test('a failed notes writer turn keeps the draft, with a warning', async () => {
  const dir = repo();
  const run = fakeRun({ simulated: false, steps: { version: { output: versionOut } }, agentText: new Error('boom') });
  const out = await run.runReleaseNotesStep({ id: 'notes', dir, agent: 'notes_writer' });
  assert.deepStrictEqual(run.writes[0].sections, {});
  assert.ok(run.logs.some((l) => l.level === 'warn' && /boom/.test(l.message)));
  assert.ok(out.notes);
});
