---
order: 173
---

<!-- section:workflows -->
## Deps (`workflows/deps.yaml`)

Code & Build (#284). Updates a dependency or a build tool (input `package`; empty: the outdated ones of
input `group`) and proves it rather than reviewing it: update (the developer regenerates the lockfile,
says whether it took a major version and lists the upstream changelog; an app dependency gets its
changeset line as a patch) → dependency check (#166: malicious packages, install scripts, the new direct
dependency gate, before anything installs or runs the new packages) → install → build (the builder,
`build-audit-<language>`) → the whole suite → secret scan (#49). A major version whose build or tests fail
goes back to the developer with the changelog at most `max_major_rounds` times, then to you (one more round,
stay on the current major, or stop). Nothing lands without every check; every developer turn goes through
the dependency check, the install and the build again. `mode` as Fix: Local
merges and pushes; Remote and Fork + PR open a pull request whose CI builds every platform it runs on.
