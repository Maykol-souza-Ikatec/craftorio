// #353: on Windows, agents that read a file through Windows PowerShell 5.1 (`Get-Content -Raw <file>`)
// get a UTF-8 file without a BOM decoded as the ANSI code page ("não" comes out as "nÃ£o"), and the
// write-doc reviewer scored valid pt-BR documents down as "corrupted". Every agent on Windows, with
// commands or read-only (Codex reads files through its shell), is told how to read UTF-8
// (capabilities.encodingGuide); other hosts get nothing. The Windows-only test runs the command the
// guide names through powershell.exe on a UTF-8 file with accents.
require('../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const caps = require('../../engine/capabilities');

const ACCENTED = 'Quem usa o Despesas não consegue ver de relance: ação, opção, código.';

test('encodingGuide (#353): an agent on Windows is told to read files as UTF-8 in PowerShell; macOS and Linux get nothing', () => {
  assert.equal(typeof caps.encodingGuide, 'function', 'capabilities.encodingGuide(platform) gives the Windows reading guidance');
  const guide = caps.encodingGuide('win32');
  assert.match(guide, /`Get-Content[^`]*-Encoding UTF8[^`]*`/i, 'names the PowerShell command that reads UTF-8');
  assert.match(guide, /corrupt/i, 'says mojibake from the ANSI default is not a corrupted file');
  assert.equal(caps.encodingGuide('linux'), '', 'Linux unchanged');
  assert.equal(caps.encodingGuide('darwin'), '', 'macOS unchanged');
});

// A read-only agent (the write-doc reviewer's capabilities) in a mock run, its guide answering for `platform`
const READ_ONLY_WORKFLOW = [
  'apiVersion: craftorio/v1',
  'kind: Workflow',
  'metadata: { name: fixture-utf8-353 }',
  'agents:',
  '  reviewer:',
  '    provider: claude',
  '    model: mock-model',
  '    system_prompt: "You are the reviewer."',
  '    capabilities: { tools: [read], web: false }',
  'steps:',
  '  - id: review',
  '    agent: reviewer',
  '    prompt: "Review the translation."',
  '',
].join('\n');

async function firstPromptOn(t, platform) {
  const { WorkflowRun } = require('../../engine/workflow');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'utf8-run-353-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'utf8-353.yaml');
  fs.writeFileSync(file, READ_ONLY_WORKFLOW);
  // the guide answers for `platform`; the run itself stays on this host (a stubbed process.platform would
  // take the engine's own Windows paths: PATH refresh through reg.exe, taskkill)
  const original = caps.encodingGuide;
  caps.encodingGuide = () => original(platform);
  try {
    const run = new WorkflowRun({ file, inputs: {}, mock: true, runsDir: path.join(dir, 'runs') });
    const events = [];
    run.on('event', (ev) => events.push(ev));
    await run.start();
    return events.find((e) => e.type === 'session.message_sent').prompt;
  } finally {
    caps.encodingGuide = original;
  }
}

test('encodingGuide (#353): a read-only agent on Windows gets it on its first turn; on Linux its prompt is unchanged', { timeout: 60000 }, async (t) => {
  process.env.CRAFTORIO_MOCK_DELAY_SCALE = '0.05';
  const windows = await firstPromptOn(t, 'win32');
  assert.match(windows, /^<system>\nYou are the reviewer\.\n\n[^\n]*-Encoding UTF8/, 'the reviewer (tools: [read]) is told how to read UTF-8');
  const linux = await firstPromptOn(t, 'linux');
  assert.doesNotMatch(linux, /Encoding UTF8|Get-Content/, 'other hosts unchanged');
  assert.match(linux, /^<system>\nYou are the reviewer\.\n<\/system>/);
});

test('encodingGuide (#353): the PowerShell command it names reads a UTF-8 file with accents as UTF-8', { skip: process.platform !== 'win32' && 'Windows only (Windows PowerShell 5.1)' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'utf8-read-353-'));
  try {
    const file = path.join(dir, 'intent.pt-BR.md');
    fs.writeFileSync(file, `${ACCENTED}\n`, 'utf8'); // no BOM, as the agents write it
    const command = /`(Get-Content[^`]*)`/i.exec(caps.encodingGuide('win32') || '')?.[1];
    assert.ok(command, 'the guide names a Get-Content command');
    const read = command.replace(/<[^>]+>/, `'${file.replace(/'/g, "''")}'`);
    // the decoded text goes back as base64 of its UTF-8 bytes: the console's own encoding plays no part
    const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      `[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes((${read})))`], { encoding: 'utf8' }).trim();
    const text = Buffer.from(out, 'base64').toString('utf8');
    assert.equal(text.trim(), ACCENTED, 'the accents come back, no "nÃ£o"');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
