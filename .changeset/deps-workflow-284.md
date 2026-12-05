---
"@craftorio/engine": minor
"@craftorio/shared": patch
---

A Deps workflow updates a dependency or a build tool and proves it (#284): the developer updates it with its lockfile (and the changeset line of an app dependency, as a patch), then the install, the build, the whole suite, the secret scan and the dependency guard run before anything lands; a breaking major upgrade gets developer rounds with the upstream changelog, then your decision. Remote mode opens a pull request whose CI builds every platform.
