// skills/unit-test-writer-rust/SKILL.md (#200): the Rust test writer's guidance for the shared build cache
// (packages/engine/engine/build-cache.js gives each run CARGO_TARGET_DIR = <workspace>/cache/cargo/<project>/<toolchain>,
// shared by every worktree of the project): use the CARGO_TARGET_DIR the run has, never `cargo clean`, and run
// the affected crates first with `cargo test -p <crate>` (packages/engine/engine/cargo-affected.js).
// Acceptance tests written before the guidance; the file is read at test time.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const SKILL = () => fs.readFileSync(path.join(ROOT, 'skills', 'unit-test-writer-rust', 'SKILL.md'), 'utf8');

test('#200 unit-test-writer-rust: CARGO_TARGET_DIR is the shared target, no longer forbidden', () => {
  const text = SKILL();
  assert.match(text, /CARGO_TARGET_DIR/);
  assert.doesNotMatch(text, /never set `?CARGO_TARGET_DIR/i);
});

test('#200 unit-test-writer-rust: says never to run cargo clean', () => {
  assert.match(SKILL(), /(never|do not|don't)[^.\n]*cargo clean/i);
});

test('#200 unit-test-writer-rust: runs the affected crates first with cargo test -p', () => {
  const text = SKILL();
  assert.match(text, /affected crate/i);
  assert.match(text, /cargo test[^\n]*-p\b/);
});
