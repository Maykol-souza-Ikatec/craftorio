// Screenshot seed of the first-run Setup (--view setup, #319): a first run (the Setup not done),
// opened on one step of its stepper (--mode, default agents; #643, #69: agents and first-project only).
// #134: Git reads an empty global config and no system one (GIT_CONFIG_GLOBAL, GIT_CONFIG_NOSYSTEM), never
// the machine's: the Version control step (--mode agents --click #btn-setup-simulation) shows the Git
// row's "No commit identity" warning with the two `git config --global` commands.

const fs = require('fs');
const path = require('path');

function seed({ ws, workspace }) {
  workspace.writeSettings(ws, { setupDone: false });
  const config = path.join(ws.root, 'empty.gitconfig');
  fs.writeFileSync(config, '');
  Object.assign(process.env, { GIT_CONFIG_GLOBAL: config, GIT_CONFIG_NOSYSTEM: '1' });
}

async function open({ args, js, pause }) {
  // Settings' Run setup again, on the asked step (an older --ref has no Setup: Home)
  await js(`if (window.Setup) await window.Setup.open(${JSON.stringify(args.mode || 'agents')})`);
  await pause(1500); // the CLI checks
}

module.exports = {
  modes: ['agents', 'first-project'],
  open,
  seed,
};
