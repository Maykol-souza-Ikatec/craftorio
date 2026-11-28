// Screenshot seed of the first-run Setup (--view setup, #319): a first run (the Setup not done),
// opened on one step of its stepper (--mode, default agents; #643, #69: agents and first-project only).
// #134: Git reads an empty global config and no system one (GIT_CONFIG_GLOBAL, GIT_CONFIG_NOSYSTEM), never
// the machine's: the Version control step (--mode agents --click #btn-setup-simulation) shows the Git
// row's "No commit identity" warning with the two `git config --global` commands.
// #122: --agents claude-signed-out: Claude Code saved as the orchestrator but signed out, Codex the only
// ready AI (env:details stubbed): the AIs step shows the fallback without saving it over the owner's choice.

const fs = require('fs');
const path = require('path');

const READY = (id, name) => ({ id, name, path: `/usr/bin/${id}`, version: '1.0.0', connected: true, auth: true });
const CLAUDE_SIGNED_OUT = [
  { id: 'claude', name: 'Claude Code', path: '/usr/bin/claude', version: '1.0.0', connected: false, auth: true, signInCommand: 'claude auth login' },
  READY('codex', 'Codex CLI'),
  { id: 'grok', name: 'Grok Build', path: null, connected: false, installCommand: 'npm install -g grok' },
  READY('gh', 'GitHub CLI'),
  READY('git', 'Git'),
];

function seed({ args, ws, workspace }) {
  workspace.writeSettings(ws, { setupDone: false, ...(args.agents === 'claude-signed-out' ? { orchestratorProvider: 'claude' } : {}) });
  const config = path.join(ws.root, 'empty.gitconfig');
  fs.writeFileSync(config, '');
  Object.assign(process.env, { GIT_CONFIG_GLOBAL: config, GIT_CONFIG_NOSYSTEM: '1' });
}

async function open({ args, js, pause }) {
  if (args.agents === 'claude-signed-out') {
    const { ipcMain } = require('electron');
    ipcMain.removeHandler('env:details');
    ipcMain.handle('env:details', () => CLAUDE_SIGNED_OUT);
  }
  // Settings' Run setup again, on the asked step (an older --ref has no Setup: Home)
  await js(`if (window.Setup) await window.Setup.open(${JSON.stringify(args.mode || 'agents')})`);
  await pause(1500); // the CLI checks
}

module.exports = {
  modes: ['agents', 'first-project'],
  open,
  options: {
    agents: ['claude-signed-out'],
  },
  seed,
};
