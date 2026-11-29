---
"@craftorio/front-analyser": minor
"@craftorio/front-build": minor
"@craftorio/engine": minor
"@craftorio/contract": minor
"@craftorio/shared": patch
---

A dedicated Security workflow (`security.yaml`, #159) fixes a security finding and proves it with the tool that found
it: a branch per kind (dependency, code, secret, malicious package), a final check that runs the finding's tool and the
dependency scanners again, a major upgrade tried on its own branch before a gate, separate gates for a secret's rotation
and for rewriting the history, and a patch release suggested at the end. The Security tab's "Create issue and
prioritize" plans on it with the finding's group as the run's inputs, "Fix all without a major upgrade" plans one item
for all of them, and the roadmap row lists the item's findings.
