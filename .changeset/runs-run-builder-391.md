---
"@craftorio/front-build": minor
"@craftorio/ui-kit": patch
"@craftorio/shared": patch
---

Runs, Run and Builder: in Simulation mode, Workflows › Runs and Artifacts list simulated runs by default, and a visible line says how many are hidden with a Show button. The Run screen has one tab row (Artifacts, Session, Events, Chat, 3D, each tab linked to its panel), a breadcrumb back to Workflows › Runs, and its Events tab is a table (time, type, step, one-line summary) with chips by family, a search, "showing N of M" and the JSON only on demand. The Builder's Save is the primary button; Run stays disabled until the workflow has a name and every agent step a task, with what is missing written next to it; the Builder's labels, the "Saved to issue" date and Artifacts' "Show N more" follow the app's language.
