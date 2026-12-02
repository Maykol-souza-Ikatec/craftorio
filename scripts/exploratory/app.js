// Starts and stops the exploratory battery's test app (#222, docs/agents/testing/exploratory.md), for the
// variants still walked by hand:
//   node scripts/exploratory/app.js start <folder>   the app on a first start: <folder>/workspace and
//                                                    <folder>/user-data empty (the Setup opens), simulation only
//   node scripts/exploratory/app.js stop <folder>    stops the app started there (its PID in <folder>/app.pid)
// The environment is the E2E suite's (features/support/app.js appEnv: CRAFTORIO_SIMULATION_ONLY=1, sign-in off,
// HOME inside <folder>), and the app is the E2E suite's Electron entry (features/support/electron-main.js), so no
// session, account or CLI login of this machine shows and nothing leaves the machine.

'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { appEnv } = require('../../features/support/app');

const ROOT = path.join(__dirname, '..', '..');
const pidFile = (dir) => path.join(dir, 'app.pid');

/** Starts the app on dir (empty workspace and data folder) → its PID. */
function start(dir) {
  fs.mkdirSync(path.join(dir, 'workspace'), { recursive: true });
  const env = appEnv(dir, { theme: 'light', size: '1400x900' });
  const child = spawn(require('electron'), [path.join(ROOT, 'features', 'support', 'electron-main.js')], {
    cwd: ROOT, env, detached: true, stdio: 'ignore',
  });
  child.unref();
  fs.writeFileSync(pidFile(dir), String(child.pid));
  return child.pid;
}

/** Stops the app started on dir → true when one was running. */
function stop(dir) {
  if (!fs.existsSync(pidFile(dir))) return false;
  const pid = Number(fs.readFileSync(pidFile(dir), 'utf8'));
  fs.rmSync(pidFile(dir), { force: true });
  try {
    // the whole group on POSIX (detached: Electron's helpers too); the process itself on Windows
    process.kill(process.platform === 'win32' ? pid : -pid);
    return true;
  } catch {
    return false;
  }
}

if (require.main === module) {
  const [command, dir] = process.argv.slice(2);
  if (!['start', 'stop'].includes(command) || !dir) {
    console.error('usage: node scripts/exploratory/app.js start|stop <folder>');
    process.exit(2);
  }
  const folder = path.resolve(dir);
  if (command === 'start') console.log(`started the test app (pid ${start(folder)}) on ${folder}`);
  else console.log(stop(folder) ? 'stopped the test app' : `no test app was running on ${folder}`);
}

module.exports = {
  start,
  stop,
};
