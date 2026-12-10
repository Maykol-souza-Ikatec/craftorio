// #275 (acceptance tests, written before the code): the fake whisper-cli fixture
// (test/fixtures/fake-whisper.js) never writes `undefined.txt`. A bare `node --test` on the tree picks
// it up as a test file (Node's default patterns include **/test/**/*.js) and runs it with no
// arguments: with no `-of <base>` it must write nothing (`undefined.txt` appeared at the root of
// worktrees after the suite). With `-of` it still writes `<base>.txt` (what speech.transcribe reads).
// Seam: the fixture as a program (spawned with node in a temp folder as its current folder).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const FIXTURE = path.join(__dirname, '..', 'fixtures', 'fake-whisper.js');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-whisper-275-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('#275 fake-whisper run with no arguments (as a bare node --test does) writes no undefined.txt in its current folder', (t) => {
  const cwd = tempDir(t);
  spawnSync(process.execPath, [FIXTURE], { cwd, encoding: 'utf8', timeout: 20000 });
  assert.deepEqual(fs.readdirSync(cwd).filter((f) => /^undefined/i.test(f)), []);
});

test('#275 fake-whisper run under node --test (no arguments) writes no undefined.txt in its current folder', (t) => {
  const cwd = tempDir(t);
  spawnSync(process.execPath, ['--test', FIXTURE], { cwd, encoding: 'utf8', timeout: 30000 });
  assert.deepEqual(fs.readdirSync(cwd).filter((f) => /^undefined/i.test(f)), []);
});

test('#275 fake-whisper with -of <base> still writes the transcript to <base>.txt', (t) => {
  const cwd = tempDir(t);
  const base = path.join(cwd, 'transcript');
  spawnSync(process.execPath, [FIXTURE, '-f', path.join(cwd, 'in.wav'), '-of', base], { cwd, encoding: 'utf8', timeout: 20000, env: { ...process.env, FAKE_WHISPER_TEXT: 'ola 275' } });
  assert.equal(fs.readFileSync(`${base}.txt`, 'utf8'), 'ola 275');
});
