---
"@craftorio/contract": minor
"@craftorio/engine": minor
---

Simulated local issues (#38): in simulation, a project with no repository gets a first local issue from the Product Owner's Create and from a simulated `issue` run. The issue record carries `simulated: true`, is never filed on a platform, and a real run refuses it. New channel `backlog:clear-simulated` (`clearSimulatedIssues`) removes them in one action.
