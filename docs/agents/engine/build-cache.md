# Rust build cache

The shared Cargo target per project and toolchain, sccache, the affected crates first and the cache's cap (#200).

## Shared target

For a worktree with a `Cargo.toml` at its root, `prepareBuildCache` (`run/checkout.js`) sets
`CARGO_TARGET_DIR` to `<workspace>/cache/cargo/<project>/<toolchain>` (`build-cache.js`; the
toolchain key is `rustc -vV`'s release + host, so another toolchain gets its own folder) and
`RUSTC_WRAPPER=sccache` when `sccache --version` answers. Projects without a root `Cargo.toml`
(Node, this repository's `native/`) get no new variable. Simulated runs skip it.

- Every run of the project reuses the compiled dependencies; only the changed crates rebuild.
- Two runs building at once wait on cargo's own lock on the target folder: no lock of ours.
- The env (`this.buildEnv`) reaches the agents (`sessions.js`), the suite, the build/check steps
  and the agents' test requests; both names are in `child-env.js`'s `ALLOWED_NAMES`, or the
  suite's allowlist would drop them. The command guide (`depsGuide`) tells agents never to
  `cargo clean` and to test the affected crates first; the Rust skills say the same.
- No worktree gets its own `target/`; `removeWorktree` / `cleanupWorktrees` unlink a `target`
  link first (`unlinkBuildTarget`), so a delete never follows it into the cache.

## Affected crates first

The suite's `scope: affected` round on a Cargo workspace (`affectedRound`, `run/machine-steps.js`)
reads `cargo metadata --no-deps`, maps the changed files to their crates and adds the workspace
crates that depend on them (`cargo-affected.js`), then runs `cargo test -p <crate>…` first. A red
round is the result (fail fast); a green one is followed by the whole workspace, as before. A
change to `Cargo.lock` or the root `Cargo.toml` runs the whole workspace only.

## Bounded disk

Each toolchain folder's mtime is touched on use. The cleanup of ended runs (`service/areas/runs.js`)
calls `pruneBuildCache`, which removes the oldest folders above 30 GB (`MAX_BYTES`), skipping the
ones used in the last 12 hours. Settings › General › Build cache shows the folder and size and
clears it (`buildCache:info`, `buildCache:clear`).
