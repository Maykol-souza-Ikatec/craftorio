# Rust build cache

The shared Cargo target per project and toolchain, sccache, the affected crates first and the cache's cap (#200).

## Shared target, one slot per checkout

For a worktree with a `Cargo.toml` at its root, `prepareBuildCache` (`run/checkout.js`) finds the
toolchain folder `<workspace>/cache/cargo/<project>/<toolchain>` (`build-cache.js`; the toolchain
key is `rustc -vV`'s release + host, so another toolchain gets its own folder) and sets
`RUSTC_WRAPPER=sccache` when `sccache --version` answers. Projects without a root `Cargo.toml`
(Node, this repository's `native/`) get no new variable. Simulated runs skip it.

- `CARGO_TARGET_DIR` is a **slot** of that folder, `slot-<n>`, claimed per checkout
  (`claimTargetSlot`): the run's worktree, its `<run>-base` and its `<run>-green` checkouts each take
  their own, held by a lock file (`slot-<n>.lock`, deps-cache's `acquireLock`) until
  `finishWorktree` releases them (`releaseBuildSlots`). Two checkouts never share a target dir at
  the same time: Cargo decides a workspace crate is fresh from source mtimes with workspace-relative
  paths, so a shared dir would run another checkout's test binaries (rust-lang/cargo#6529), and on
  Windows a rebuild would hit a binary another run is executing.
- A slot remembers the checkout that last built it (`.craftorio-checkout`). Claimed by another one,
  it first runs `cargo clean -p <member>…` for the workspace's own crates: the compiled dependencies
  stay, so a later run of the project rebuilds only its crates. sccache (when installed) shares the
  compilation across slots and projects.
- The env (`this.buildEnv`) reaches the agents (`sessions.js`), the suite, the build/check steps
  and the agents' test requests; both names are in `child-env.js`'s `ALLOWED_NAMES`, or the
  suite's allowlist would drop them. The base and last-green checks (`suite-step.js`) get their own
  slot's env (`checkoutEnv`). The command guide (`depsGuide`) tells agents never to `cargo clean`,
  to pass `--target-dir` to the base and to test the affected crates first; the Rust skills say the
  same.
- Sandboxed agents (#89): the slot is added to the session's `writableRoots`; `RUSTC_WRAPPER` is not
  passed to a provider whose sandbox has no network (`sandboxNoNetwork`, Codex), since sccache
  talks to a local server.
- No worktree gets its own `target/`; `removeWorktree` / `cleanupWorktrees` unlink a `target`
  link first (`unlinkBuildTarget`), so a delete never follows it into the cache.

## Affected crates first

The suite's `scope: affected` round on a Cargo workspace (`affectedRound`, `run/machine-steps.js`)
reads `cargo metadata --no-deps`, maps the changed files to their crates and adds the workspace
crates that depend on them (`cargo-affected.js`), then runs `cargo test -p <crate>…` first. A red
round is the result (fail fast); a green one is followed by the whole workspace, as before. A
change to `Cargo.lock` or the root `Cargo.toml` runs the whole workspace only.

- The narrowed command drops `--workspace`, `--all` and `--exclude` (cargo ignores `-p` next to
  them). A command that already names `-p`/`--package`, a compound command, or a change touching
  every member gives no affected round: the whole workspace runs once.
- "A plain `cargo test`" is one predicate, `isPlainCargoTest` (`suite-step.js`), shared with
  `cargoNoFailFast`.

## Bounded disk

Each toolchain folder and slot's mtime is touched on use. The cleanup of ended runs
(`service/areas/runs.js`) calls `pruneBuildCache`, which removes the least recently used units
until the cache fits 30 GB (`MAX_BYTES`): a toolchain folder none of whose slots is held goes
whole; in a folder in use, only its free slots go. **A slot held by a run is never removed**, so the
cache can stay above the cap while runs hold more than that. Settings › General › Build cache shows
the folder and size and clears it (`buildCache:info`, `buildCache:clear`); Clear skips the slots in
use too and says how many folders it kept (`kept`).
