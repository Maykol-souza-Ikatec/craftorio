// #202 acceptance (written before the code): the one-click install of lizard (packages/engine/domains/machine/install-commands.js),
// per platform, with Python when it is missing, run in the command terminal like the other installs and, from a remote
// client, on the engine's machine (packages/engine/service/areas/cli-setup.js).
// The contract this file pins (assumptions, the developer implements them):
// - `lizard` is one more id of installCommands(platform, opts) / installCommand('lizard', platform, opts) / installHint;
// - opts take two more probes next to `brew`: `python` (a Python >= 3.8 was found on this machine) and `pipx` (pipx
//   was found); a call without them looks them up on this machine (like `brew`, #401);
// - pipx present: `pipx install lizard`; else Python present: `<python> -m pip install --user lizard` (python, py or
//   python3); Python absent: the platform's Python install first (winget Python.Python.3.12 on Windows, `brew install
//   python` on macOS with Homebrew, a distro package on Linux, which may be prose like the other Linux hints), then lizard;
// - terminals.js commandSpec(command, platform, opts) accepts every one of those commands (its allow list is installCommands);
// - cli-setup's job runner knows the id `lizard` and runs its install command on the engine's machine.
// Every module is required inside each test, so this file loads before the code exists.
const test = require('node:test');
const assert = require('node:assert/strict');

const installs = () => require('../../domains/machine/install-commands');
const PLATFORMS = [['win32', { brew: false }], ['darwin', { brew: true }], ['linux', { brew: false }]];
const PIP_USER = /\b(?:python3?|py)(?:\s+-3)?\s+-m\s+pip\s+install\s+--user\s+lizard\b/;
const before = (text, first, then) => {
  const a = String(text).search(first);
  const b = String(text).search(then);
  return a >= 0 && b >= 0 && a < b;
};

test('#202 Python present, no pipx: lizard installs with pip --user on Windows, macOS and Linux', () => {
  for (const [platform, opts] of PLATFORMS) {
    const cmd = installs().installCommand('lizard', platform, { ...opts, python: true, pipx: false });
    assert.match(String(cmd), PIP_USER, `${platform}: ${cmd}`);
  }
});

test('#202 pipx present: lizard installs with pipx install lizard', () => {
  for (const [platform, opts] of PLATFORMS) {
    const cmd = installs().installCommand('lizard', platform, { ...opts, python: true, pipx: true });
    assert.match(String(cmd), /\bpipx install lizard\b/, `${platform}: ${cmd}`);
  }
});

test('#202 Windows without Python: winget installs Python 3.12 first, then lizard', () => {
  const cmd = String(installs().installCommand('lizard', 'win32', { python: false, pipx: false }));
  assert.match(cmd, /winget install[^&|;]*Python\.Python\.3\.12/, cmd);
  assert.ok(before(cmd, /Python\.Python\.3\.12/, /\blizard\b/), `Python before lizard: ${cmd}`);
});

test('#202 macOS with Homebrew and without Python: brew install python first, then lizard', () => {
  const cmd = String(installs().installCommand('lizard', 'darwin', { brew: true, python: false, pipx: false }));
  assert.match(cmd, /\bbrew install python(?:@3[.\d]*)?\b/, cmd);
  assert.ok(before(cmd, /brew install python/, /\blizard\b/), `Python before lizard: ${cmd}`);
});

test('#202 Linux without Python: the hint names a distro Python package first, then lizard', () => {
  const hint = String(installs().installHint('lizard', 'linux', { python: false, pipx: false }));
  assert.match(hint, /\b(?:apt|apt-get|dnf|yum|pacman|zypper)\b[^\n]*\bpython3?\b/, hint);
  assert.ok(before(hint, /\bpython3?\b/i, /\blizard\b/), `Python before lizard: ${hint}`);
});

test('#202 installCommands lists lizard with the same command as installCommand', () => {
  for (const [platform, opts] of PLATFORMS) {
    for (const probes of [{ python: true, pipx: false }, { python: true, pipx: true }, { python: false, pipx: false }]) {
      const all = installs().installCommands(platform, { ...opts, ...probes });
      assert.ok('lizard' in all, `${platform}: lizard is an id of installCommands`);
      assert.equal(all.lizard, installs().installCommand('lizard', platform, { ...opts, ...probes }), `${platform} ${JSON.stringify(probes)}`);
    }
  }
});

test('#202 the command terminal accepts every lizard install command (its allow list is installCommands)', () => {
  const terminalsArea = require('../../service/areas/terminals');
  const { commandSpec } = terminalsArea({ ws: { root: '/home/x/ws' }, events: { emit() {} }, notify() {} });
  let checked = 0;
  for (const [platform, opts] of PLATFORMS) {
    for (const probes of [{ python: true, pipx: false }, { python: true, pipx: true }, { python: false, pipx: false }]) {
      const cmd = installs().installCommand('lizard', platform, { ...opts, ...probes });
      if (!cmd && platform === 'linux' && !probes.python) continue; // Linux without Python may be prose only
      assert.ok(cmd, `${platform} ${JSON.stringify(probes)}: a lizard install command`);
      assert.doesNotThrow(() => commandSpec(cmd, platform, { ...opts, ...probes }), `${platform} ${JSON.stringify(probes)}: ${cmd}`);
      checked++;
    }
  }
  assert.ok(checked >= 8, `${checked} commands checked`);
});

test('#202 remote engine: cli-setup installs lizard on the engine\'s machine (its own command, a fake spawn)', async () => {
  const { createCliSetup } = require('../../service/areas/cli-setup');
  const { EventEmitter } = require('events');
  const spawned = [];
  const spawn = (file, args) => {
    spawned.push([file, ...[].concat(args)].join(' '));
    const child = new EventEmitter();
    child.kill = () => true;
    return child;
  };
  const runner = createCliSetup({ spawn, check: async () => null, emit: () => {}, platform: 'win32', cwd: () => '/tmp' });
  const job = await runner.start({ id: 'lizard', action: 'install' });
  assert.equal(job.status, 'running', JSON.stringify(job));
  assert.equal(spawned.length, 1);
  assert.match(spawned[0], /\blizard\b/, spawned[0]);
  assert.equal(job.command, installs().installCommands('win32').lizard, 'the engine\'s own command, never one a client sends');
});
