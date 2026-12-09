---
order: 220
---

<!-- section:local-hero -->
- **Context limit**: `orchestrator.limits.max_total_context: 20M`. Past 20M tokens of context the run pauses before its next agent turn; choose **Continue** (another 20M) or **Stop**.
- **Context limit by complexity** (#147): `context_per_point: 8M`, `context_floor: 20M`, `context_ceiling: 120M` give each run an allowance of 8M per complexity point of its issues (their `complexity:n` labels, 3 for an issue without one or a run without issues), between the floor and the ceiling. A fixed `max_total_context` still wins. The run's chat says the allowance at its start ("Context allowance: complexity 8 → 64M"); the gate is the same.
- **Context guard rail** (#309): a workflow without context keys (every bundled one, and a custom one that sets none) pauses only past the guard rail, 200M tokens of context by default, set in **Settings › Execution › Context guard rail**. It only catches an agent going wild or looping: the gate names the guard rail and asks you to check the step still makes progress before you choose **Continue**.
