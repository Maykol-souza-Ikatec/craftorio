---
"@craftorio/front-analyser": minor
"@craftorio/engine": minor
"@craftorio/contract": minor
"@craftorio/shared": patch
---

The Security tab suggests packages of findings (#170), by rule and without a model: the compatible upgrades of one
package manager together, each major upgrade alone, code findings of the same rule or folder together, each secret
alone, a malicious package alone and first. "Create issue and prioritize the package" files one issue listing every
finding and its fix (local on a public repository, #158) and plans one Security run for all of them, with no Product
Owner call. Findings can be unchecked from a package, a package can be made by hand from the list, and a new finding
that fits a package planned and not started joins it. New channels `security:packages` and
`security:createPackageIssue`; "Fix all without a major upgrade" and `security:fixAllWithoutMajor` are removed.
