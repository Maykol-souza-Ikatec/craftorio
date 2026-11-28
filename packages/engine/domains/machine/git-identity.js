// @ts-check
// Machine: Git's commit identity (#134). Without `user.email`, Git makes one up from the machine
// (`<user>@<host>.local`), which GitHub links to no account, so a service that checks the author
// (Vercel) refuses the commit. The Setup's Git row and a real run's start warn before that happens.
// - isMachineEmail(email): true for an empty email, a `.local` host or `@localhost`.
// - commitIdentity(cwd, { env, global }) → { name, email, problem }: the effective `git config user.name` /
//   `user.email` in that folder (local over global; `global`: the global config only; never Git's auto-detected identity), null when
//   unset; problem 'missing' (no email), 'machine' (a machine address) or null. Async, never blocks.
// - identityNotice(identity) → null or { level: 'warn', message } with the fix (IDENTITY_COMMANDS).

const { execFile } = require('child_process');

const IDENTITY_COMMANDS = [
  'git config --global user.name "Your Name"',
  'git config --global user.email "you@example.com"',
];

const isMachineEmail = (email) => {
  const e = String(email || '').trim();
  return !e || /@[^@]+\.local$/i.test(e) || /@localhost$/i.test(e);
};

// one `git config <key>` in cwd: its value, or null when unset (git config exits 1) or git fails
const configValue = (cwd, key, env, global) => new Promise((resolve) => {
  // --global alone ignores [include] path=…; --includes follows it like the default lookup does
  const args = ['config', ...(global ? ['--global', '--includes'] : []), key];
  execFile('git', args, { ...(cwd ? { cwd } : {}), env: { ...process.env, ...env }, windowsHide: true, timeout: 10000 }, (err, stdout) => {
    const value = String(stdout || '').trim();
    resolve(err || !value ? null : value);
  });
});

// global: only the user's global config (the Setup, outside any repository)
async function commitIdentity(cwd, { env = {}, global = false } = {}) {
  const read = (key) => configValue(cwd, key, env, global);
  const [name, email] = await Promise.all([read('user.name'), read('user.email')]);
  const problem = !email ? 'missing' : isMachineEmail(email) ? 'machine' : null;
  return { name, email, problem };
}

function identityNotice(identity) {
  if (!identity?.problem) return null;
  const what = identity.problem === 'machine'
    ? `Git's commit email is a machine address (${identity.email})`
    : 'Git has no commit identity (user.email is not set)';
  return {
    level: 'warn',
    message: `${what}: the run's commits would not be linked to your GitHub or GitLab account, and a service that checks the author may refuse them. Set the email of that account (or its noreply address): ${IDENTITY_COMMANDS.join(' and ')}.`,
  };
}

module.exports = {
  commitIdentity,
  IDENTITY_COMMANDS,
  identityNotice,
  isMachineEmail,
};
