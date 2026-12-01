// Steps of features/200-rust-build-cache.feature (#200): Settings › General's Rust build cache, the
// Cargo target folders the runs of a Rust project share under <workspace>/cache/cargo/<project>/<toolchain>.
// Seeding: files written straight into the scenario's workspace (e2e.scratch/workspace, the folder the
// app runs on: features/support/app.js), never through the engine. The cache folder is emptied first
// (the demo seed may hold one), then each toolchain gets <toolchain>/debug/deps.rlib of exactly 1 MiB per
// "MB", under the demo project's id. The app reads the cache when Settings opens, so the seed lands
// after the app is open and before Settings is shown.
// data-testids the Settings view must carry (new in #200):
//   settings-build-cache  the Rust build cache's section (Settings › General, next to the dependency cache)
//   build-cache-path      the cache folder (<workspace>/cache/cargo)
//   build-cache-size      its size ("2 MB"), "Empty" with no toolchain folder
//   build-cache-status    what it holds, "Nothing cached…" when empty, what a Clear removed and freed
//   build-cache-clear     the Clear button (disabled when nothing is cached)
// Locators are data-testid only (skills/ui-conventions).

const fs = require('fs');
const path = require('path');
const { expect } = require('@playwright/test');
const { Given, When, Then } = require('./fixtures');

const MB = 1024 * 1024;
const TOOLCHAINS = ['stable-x86_64-unknown-linux-gnu', '1.82.0-x86_64-unknown-linux-gnu', 'nightly-x86_64-unknown-linux-gnu'];
const cargoDir = (e2e) => path.join(e2e.scratch, 'workspace', 'cache', 'cargo');
const projectDir = (e2e) => path.join(cargoDir(e2e), e2e.project.id);
const section = (page) => page.getByTestId('settings-build-cache');
const part = (page, name) => section(page).getByTestId(`build-cache-${name}`);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function emptyCache(e2e) {
  fs.rmSync(cargoDir(e2e), { recursive: true, force: true });
  fs.mkdirSync(cargoDir(e2e), { recursive: true });
}

Given("the workspace's Rust build cache holds {int} toolchains of {int} MB each", async ({ e2e }, count, size) => {
  if (count > TOOLCHAINS.length) throw new Error(`at most ${TOOLCHAINS.length} toolchains are seeded`);
  emptyCache(e2e);
  for (const toolchain of TOOLCHAINS.slice(0, count)) {
    const debug = path.join(projectDir(e2e), toolchain, 'debug');
    fs.mkdirSync(debug, { recursive: true });
    fs.writeFileSync(path.join(debug, 'libdemo_app.rlib'), Buffer.alloc(size * MB, 1));
  }
});

Given("the workspace's Rust build cache is empty", async ({ e2e }) => {
  emptyCache(e2e);
});

When('I clear the Rust build cache', async ({ e2e }) => {
  const clear = part(e2e.window, 'clear');
  await expect(clear).toBeEnabled();
  await clear.click();
});

Then('the Rust build cache shows its folder and a size of {string}', async ({ e2e }, size) => {
  const page = e2e.window;
  await expect(section(page)).toBeVisible();
  await expect(part(page, 'path')).toHaveText(new RegExp(`${escapeRe(path.join('cache', 'cargo'))}$`));
  await expect(part(page, 'size')).toHaveText(size);
});

Then("the Rust build cache's size shows {string}", async ({ e2e }, text) => {
  await expect(part(e2e.window, 'size')).toHaveText(text);
});

Then("the Rust build cache's status says it freed {string}", async ({ e2e }, size) => {
  await expect(part(e2e.window, 'status')).toContainText(size);
});

Then("the Rust build cache's status says nothing is cached", async ({ e2e }) => {
  await expect(part(e2e.window, 'status')).toHaveText(/nothing cached/i);
});

Then("the Rust build cache's Clear button is {word}", async ({ e2e }, state) => {
  const clear = part(e2e.window, 'clear');
  if (state === 'enabled') await expect(clear).toBeEnabled();
  else if (state === 'disabled') await expect(clear).toBeDisabled();
  else throw new Error(`unknown button state "${state}" (enabled | disabled)`);
});

Then("the workspace's Rust build cache holds no toolchain folders", async ({ e2e }) => {
  const dir = projectDir(e2e);
  const left = fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => TOOLCHAINS.includes(n)) : [];
  expect(left).toEqual([]);
});
