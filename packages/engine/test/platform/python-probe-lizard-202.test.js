// #202 review: lizard's install variants and the Python probe.
// - packages/engine/domains/machine/python-probe.js probes this machine's Python / pipx / package manager off the main
//   thread (providers.resolveCommandAsync, then `<python> -m pip --version` in the tool worker) and registers its last
//   answer as install-commands.js's synchronous lookup. Only who needs lizard's command probes: installCommands(),
//   the other tools' commands and terminals.js commandSpec never do.
// - install-commands.js lizardInstallCommands(platform) lists every variant, and terminals.js commandSpec accepts the
//   command the facts gave even after the machine's Python changed (no stale allow list).
// The boundary faked: packages/engine/engine/providers.js resolveCommandAsync (replaced before python-probe.js loads):
// no Python resolves, so no `-m pip --version` ever runs; a fake pipx resolves. No real install, no real Python.
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('events');

const providers = require('../../engine/providers');
const lookups = [];
providers.resolveCommandAsync = async (cmd) => {
  lookups.push(String(cmd));
  return cmd === 'pipx' ? { file: '/fake/bin/pipx', shell: false } : null;
};
const { probePython } = require('../../domains/machine/python-probe');
const installs = require('../../domains/machine/install-commands');
const terminalsArea = require('../../service/areas/terminals');
const { createCliSetup } = require('../../service/areas/cli-setup');

const { commandSpec } = terminalsArea({ ws: { root: '/home/x/ws' }, events: { emit() {} }, notify() {} });
const PLATFORMS = [['win32', { brew: false }], ['darwin', { brew: true }], ['linux', { brew: false }]];

function fakeSpawn() {
  const spawned = [];
  const spawn = (file, args) => {
    spawned.push([file, ...[].concat(args)].join(' '));
    const child = new EventEmitter();
    child.kill = () => true;
    return child;
  };
  return { spawn, spawned };
}

// ---- the probe runs only for lizard ---------------------------------------------------------------------------

test('#202 review: loading python-probe.js does not probe', () => {
  assert.deepEqual(lookups, []);
});

test('#202 review: installCommands(), the other tools\' commands and hints, and commandSpec never start the Python probe', () => {
  for (const [platform, opts] of PLATFORMS) {
    installs.installCommands(platform);
    installs.installCommands(platform, opts);
    for (const id of ['claude', 'codex', 'gh', 'git', 'glab', 'gitleaks', 'osv-scanner', 'whisper-cli', 'lizard']) {
      installs.installCommand(id, platform);
      installs.installHint(id, platform);
      installs.installHintKey(id, platform);
    }
    installs.lizardInstallCommands(platform);
  }
  assert.doesNotThrow(() => commandSpec('winget install --id GitHub.cli -e', 'win32'));
  assert.doesNotThrow(() => commandSpec('npm install -g @openai/codex', 'linux'));
  assert.doesNotThrow(() => commandSpec('gh auth login', 'darwin'));
  assert.doesNotThrow(() => commandSpec('pipx install lizard', 'linux'));
  assert.throws(() => commandSpec('rm -rf ~', 'linux'), /Only the commands the app suggests/);
  assert.deepEqual(lookups, [], 'no lookup of python, pipx or a package manager');
});

test('#202 review: cli-setup\'s install of another tool does not probe Python', async () => {
  const { spawn, spawned } = fakeSpawn();
  const runner = createCliSetup({ spawn, check: async () => null, emit: () => {}, platform: 'win32', cwd: () => '/tmp' });
  const job = await runner.start({ id: 'gh', action: 'install' });
  assert.equal(job.status, 'running', JSON.stringify(job));
  assert.equal(spawned.length, 1);
  assert.deepEqual(lookups, []);
});

test('#202 review: cli-setup\'s lizard install probes first, and its command follows the probe (pipx found)', async () => {
  const { spawn, spawned } = fakeSpawn();
  const runner = createCliSetup({ spawn, check: async () => null, emit: () => {}, platform: 'win32', cwd: () => '/tmp' });
  const job = await runner.start({ id: 'lizard', action: 'install' });
  const expected = [...installs.pythonCommandsOf(process.platform).map((c) => c.split(' ')[0]), 'pipx'];
  for (const cmd of expected) assert.ok(lookups.includes(cmd), `${cmd} looked up: ${JSON.stringify(lookups)}`);
  if (process.platform === 'linux') for (const pkg of installs.LINUX_PACKAGE_MANAGERS) assert.ok(lookups.includes(pkg), `${pkg} looked up`);
  assert.equal(job.command, 'pipx install lizard');
  assert.equal(spawned.length, 1);
  assert.match(spawned[0], /pipx install lizard/);
});

test('#202 review: the probe is kept: a second probe (and concurrent ones) within the minute looks nothing up', async () => {
  const before = lookups.length;
  const [a, b] = await Promise.all([probePython(), probePython()]);
  assert.equal(lookups.length - before, 0, JSON.stringify(lookups.slice(before)));
  assert.deepEqual({ ...a }, { python: null, pipx: true, pkg: null });
  assert.deepEqual({ ...b }, { ...a });
  assert.equal(installs.installCommand('lizard', 'linux'), 'pipx install lizard', 'the lookup is the probe\'s last answer');
});

// ---- every variant, accepted whatever the machine's Python became -------------------------------------------

const WINGET = 'winget install -e --id Python.Python.3.12 --scope user && "%LOCALAPPDATA%\\Programs\\Python\\Python312\\python.exe" -m pip install --user lizard';
const pipUser = (exe) => `${exe} -m pip install --user lizard || ${exe} -m pip install --user --break-system-packages lizard`;
const EXPECTED_VARIANTS = {
  win32: ['pipx install lizard', 'python -m pip install --user lizard', 'py -3 -m pip install --user lizard', WINGET],
  darwin: ['pipx install lizard', pipUser('python3'), pipUser('python'), 'brew install python pipx && pipx install lizard'],
  linux: [
    'pipx install lizard', pipUser('python3'), pipUser('python'),
    'sudo apt-get install -y python3 pipx && pipx install lizard',
    'sudo dnf install -y python3 pipx && pipx install lizard',
    'sudo pacman -S --needed --noconfirm python python-pipx && pipx install lizard',
    'sudo zypper install -y python3 python3-pipx && pipx install lizard',
  ],
};

test('#202 review: lizardInstallCommands covers pipx, a present Python and the platform\'s Python install (win32, darwin, linux)', () => {
  assert.deepEqual([...installs.LINUX_PACKAGE_MANAGERS].sort(), ['apt-get', 'dnf', 'pacman', 'zypper']);
  for (const [platform, expected] of Object.entries(EXPECTED_VARIANTS)) {
    const all = installs.lizardInstallCommands(platform);
    assert.deepEqual([...all].sort(), [...expected].sort(), platform);
    assert.equal(new Set(all).size, all.length, `${platform}: no duplicates`);
  }
});

test('#202 review: lizardInstallCommands holds whatever installCommand gives for each probe', () => {
  for (const [platform, opts] of PLATFORMS) {
    const all = installs.lizardInstallCommands(platform);
    // the probe only ever answers one of the platform's Python commands (pythonCommandsOf)
    const pythons = installs.pythonCommandsOf(platform).map((python) => ({ python, pipx: false }));
    for (const probes of [{ python: true, pipx: false }, { python: false, pipx: true }, { python: false, pipx: false }, ...pythons]) {
      for (const brew of [true, false]) {
        const cmd = installs.installCommand('lizard', platform, { ...opts, brew, ...probes });
        if (cmd) assert.ok(all.includes(cmd), `${platform} ${JSON.stringify({ brew, ...probes })}: ${cmd}`);
      }
    }
  }
});

// last: it replaces the probe's lookup (setPythonLookup) to walk the machine's states
test('#202 review: the command terminal still accepts the facts\' lizard command after the machine\'s Python changed (no stale allow list)', (t) => {
  t.after(() => installs.setPythonLookup(null));
  // the machine's states in the order a user goes through them: nothing, a package manager, a Python, pipx
  // (a Python: one of the platform's commands, the only answers the probe gives)
  const statesOf = (platform) => [
    { python: null, pipx: false, pkg: null },
    { python: null, pipx: false, pkg: 'apt-get' },
    { python: null, pipx: false, pkg: 'pacman' },
    ...installs.pythonCommandsOf(platform).map((python) => ({ python, pipx: false, pkg: 'apt-get' })),
    { python: installs.pythonCommandsOf(platform)[0], pipx: true, pkg: null },
  ];
  let checked = 0;
  for (const [platform, opts] of PLATFORMS) {
    const STATES = statesOf(platform);
    for (const [i, from] of STATES.entries()) {
      installs.setPythonLookup(() => ({ ...from }));
      const given = installs.installCommand('lizard', platform, { brew: opts.brew });
      if (!given) continue; // no one-line command (the prose)
      assert.ok(installs.lizardInstallCommands(platform).includes(given), `${platform} ${JSON.stringify(from)}: ${given} is a variant`);
      for (const to of [...STATES.slice(i + 1), STATES[0]]) {
        installs.setPythonLookup(() => ({ ...to }));
        assert.doesNotThrow(() => commandSpec(given, platform), `${platform}: ${given} given with ${JSON.stringify(from)}, run with ${JSON.stringify(to)}`);
        checked++;
      }
    }
  }
  assert.ok(checked >= 20, `${checked} commands checked`);
  assert.deepEqual(lookups.filter((c) => c !== 'pipx' && !/^python|^py$|^apt-get|^dnf|^pacman|^zypper/.test(c)), [], 'nothing else looked up');
});
