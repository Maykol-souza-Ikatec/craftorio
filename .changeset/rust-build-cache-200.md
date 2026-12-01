---
"@craftorio/contract": minor
"@craftorio/engine": minor
---

Rust runs share a Cargo target per project and toolchain (`CARGO_TARGET_DIR` under `<workspace>/cache/cargo`, sccache as `RUSTC_WRAPPER` when installed) and the suite tests the affected crates first (#200). New channels `buildCache:info` and `buildCache:clear` (Settings › General › Build cache); the cache is capped at 30 GB, least recently used folders first. One target slot per checkout building at the same time; `buildCache:clear` keeps the slots in use and returns how many (`kept`).
