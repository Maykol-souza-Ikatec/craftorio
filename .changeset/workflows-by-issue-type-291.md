---
"@craftorio/engine": minor
"@craftorio/front-analyser": minor
"@craftorio/front-build": minor
"@craftorio/shared": minor
"@craftorio/ui-kit": patch
---

Workflows per issue type (#291): Project Settings › Workflows lists the 11 issue types with their workflow (badged default, adjusted, from the repository or coming soon with the workflow that runs instead), mode and proof, with filters and "Restore defaults"; the project wizard's step 3 shows the same grid pre-filled with the defaults and the analysis's adjustments (with their reason). Each choice is saved as the type's entry in the project's `workflowKinds`, the one the engine runs.
