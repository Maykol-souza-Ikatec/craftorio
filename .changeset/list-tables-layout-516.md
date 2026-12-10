---
"@craftorio/front-ai": patch
"@craftorio/front-analyser": patch
"@craftorio/ui-kit": patch
"@craftorio/shared": patch
---

Tables keep their header over their columns and stay inside their box (#516): the Agents screen's workflow tables share one grid with their header, the Skills table scrolls inside its own box instead of running past the margin, the Analytics sessions table titles its column "Active" (no stray parenthesis), and Home's Cost tile shows its token figure whole with a small "tokens" unit.
