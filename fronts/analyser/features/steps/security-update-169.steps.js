// Steps of the #169 scenarios of fronts/analyser/features/security.feature: Run, Run all and "Update the stale
// ones" bring the project's default branch up to its remote first, and a tool is stale when the commit it last
// read is behind the remote's default branch. The seeded git project ("the workspace has a git project …") is
// architecture.steps.js's, its package-lock.json and "I run all the security tools" security.steps.js's, opening
// the project and its tabs projects.steps.js's, "I reload the app" app.steps.js's. Locators are data-testid and
// roles only (skills/ui-conventions).
//
// The repositories are made under the scenario's scratch folder (e2e.scratch), with a fixed identity and no
// machine config, as fronts/build/features/steps/local-base-behind.steps.js does: `origin` is a bare repository,
// its extra commits are pushed from a second clone and fetched by the project's clone (its origin/main is ahead,
// its main is not moved: what a merged PR leaves behind).
//
// What the tab exposes (fronts/analyser/views/project/project-security-view.js):
// - existing: a tool as "security-tool-<id>" (a card before any run, a row once the tools line is open) or
//   "security-chip-<id>" (the closed line of tools), with data-state ("stale", "ok", …) and its status text
//   ("3 commits on the remote since then" is the new stale text, #169); "security-run-stale" ("Update the stale
//   ones (n)"); "security-run-all";
// - new (#169): data-testid="security-update-note": after a run that could not bring the default branch up to its
//   remote, why (uncommitted changes, another branch checked out, diverged) and the commit the tools read (its
//   short hash, at least 7 characters).

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { expect } = require('@playwright/test');
const { Given, When, Then } = require('../../../../features/steps/fixtures');

const LOAD_TIMEOUT = 30000;
const RUN_TIMEOUT = 60000;
const visible = (locator) => locator.filter({ visible: true });
const projectPage = (page) => visible(page.getByTestId('project-page')).first();
const section = (page) => visible(projectPage(page).getByTestId('security-section')).first();
// a tool in the tab, as a card / row or as a chip of the closed tools line
const toolOf = (page, id) => visible(section(page).locator(`[data-testid="security-tool-${id}"], [data-testid="security-chip-${id}"]`)).first();

function scratchOf(e2e) {
  if (!e2e.scratch) throw new Error('no scratch folder: open the app first');
  return e2e.scratch;
}

function git(e2e, cwd, args) {
  const config = path.join(scratchOf(e2e), 'empty.gitconfig');
  if (!fs.existsSync(config)) fs.writeFileSync(config, '');
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: config, GIT_AUTHOR_DATE: '2026-10-01T10:00:00Z', GIT_COMMITTER_DATE: '2026-10-01T10:00:00Z' };
  return execFileSync('git', ['-c', 'user.name=E2E', '-c', 'user.email=e2e@example.com', '-c', 'core.autocrlf=false', ...args], { cwd, env, encoding: 'utf8' }).trim();
}

// the seeded project's folder (architecture.steps.js seedGitProject: <scratch>/repos/<name>)
const folderOf = (e2e, name) => path.join(scratchOf(e2e), 'repos', name);
const originOf = (e2e, name) => path.join(scratchOf(e2e), 'remotes-169', `${name}.git`);

// what the earlier steps left uncommitted (the package files) is committed first: the clone is clean
Given('the project {string} has its main pushed to a remote', async ({ e2e }, name) => {
  const folder = folderOf(e2e, name);
  const origin = originOf(e2e, name);
  git(e2e, folder, ['add', '-A']);
  if (git(e2e, folder, ['status', '--porcelain'])) git(e2e, folder, ['commit', '-q', '-m', 'Add the package files']);
  fs.mkdirSync(origin, { recursive: true });
  git(e2e, origin, ['init', '-q', '--bare', '-b', 'main']);
  git(e2e, folder, ['remote', 'add', 'origin', origin]);
  git(e2e, folder, ['push', '-q', '-u', 'origin', 'main']);
});

// `n` commits merged on the remote's main from another clone; the project's clone fetches them, its main stays
When('the remote of the project {string} gets {int} new commit(s) on main', async ({ e2e }, name, n) => {
  const clone = path.join(scratchOf(e2e), 'remotes-169', `${name}-other-clone`);
  if (!fs.existsSync(clone)) git(e2e, scratchOf(e2e), ['clone', '-q', originOf(e2e, name), clone]);
  else git(e2e, clone, ['pull', '-q', '--ff-only']);
  for (let i = 1; i <= n; i++) {
    const file = `MERGED-${Date.now()}-${i}.md`;
    fs.writeFileSync(path.join(clone, file), `${file} (simulated data)\n`);
    git(e2e, clone, ['add', '-A']);
    git(e2e, clone, ['commit', '-q', '-m', `Merge pull request ${i}`]);
  }
  git(e2e, clone, ['push', '-q', 'origin', 'main']);
  git(e2e, folderOf(e2e, name), ['fetch', '-q', 'origin']);
});

Given('the project {string} has an uncommitted change to {string}', async ({ e2e }, name, file) => {
  fs.appendFileSync(path.join(folderOf(e2e, name), file), '\n// a change not committed yet (simulated data)\n');
});

Then('the Security tab shows the tool {string} as stale, {string}', async ({ e2e }, id, text) => {
  const tool = toolOf(e2e.window, id);
  await expect(tool).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(tool).toHaveAttribute('data-state', 'stale', { timeout: LOAD_TIMEOUT });
  await expect(tool).toContainText(text);
});

Then('the Security tab shows the tool {string} as up to date', async ({ e2e }, id) => {
  const tool = toolOf(e2e.window, id);
  await expect(tool).toBeVisible({ timeout: LOAD_TIMEOUT });
  await expect(tool).toHaveAttribute('data-state', 'ok', { timeout: RUN_TIMEOUT });
  await expect(tool).not.toContainText(/on the remote since/i);
});

Then('the Security tab offers {string}', async ({ e2e }, label) => {
  await expect(section(e2e.window).getByTestId('security-run-stale')).toHaveText(label, { timeout: LOAD_TIMEOUT });
});

When('I update the stale security tools', async ({ e2e }) => {
  const button = section(e2e.window).getByTestId('security-run-stale');
  await expect(button).toBeEnabled({ timeout: LOAD_TIMEOUT });
  await button.click();
  // the run is over once Run all is back
  await expect(section(e2e.window).getByTestId('security-run-all')).toBeEnabled({ timeout: RUN_TIMEOUT });
});

Then("the main of the project {string} is at its remote's main", async ({ e2e }, name) => {
  const folder = folderOf(e2e, name);
  await expect.poll(() => git(e2e, folder, ['rev-parse', 'main']), { timeout: LOAD_TIMEOUT, message: "main is at origin/main" })
    .toBe(git(e2e, folder, ['rev-parse', 'origin/main']));
});

Then('the main of the project {string} is still {int} commit(s) behind its remote', async ({ e2e }, name, n) => {
  const folder = folderOf(e2e, name);
  expect(git(e2e, folder, ['rev-list', '--count', 'main..origin/main'])).toBe(String(n));
});

// the note stays after the run: why main was not moved; regexes so the wording may vary
Then('the Security tab says main could not be brought up to the remote because of uncommitted changes', async ({ e2e }) => {
  const note = section(e2e.window).getByTestId('security-update-note');
  await expect(note).toBeVisible({ timeout: RUN_TIMEOUT });
  await expect(note).toContainText(/uncommitted/i);
});

Then('the Security tab names the commit of the project {string} the tools read', async ({ e2e }, name) => {
  const head = git(e2e, folderOf(e2e, name), ['rev-parse', 'HEAD']);
  const note = section(e2e.window).getByTestId('security-update-note');
  await expect(note).toBeVisible({ timeout: RUN_TIMEOUT });
  await expect(note).toContainText(head.slice(0, 7));
});
