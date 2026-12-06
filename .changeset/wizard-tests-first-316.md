---
"@craftorio/front-analyser": patch
"@craftorio/front-build": patch
"@craftorio/shared": patch
---

The Feature cards of the new-project wizard's step 3 and of the project's Workflows settings say what the run does: "tests first" (the acceptance tests from the issue before the code) and "code first", with "· with E2E" only when the project has an E2E suite; a project without one gets one Fix card per mode instead of an "…, then E2E" card that runs the same, and its reason line says code first writes the acceptance tests after the code (#316). Saved projects and runs keep their variants.
