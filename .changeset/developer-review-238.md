---
"@craftorio/engine": minor
---

The developer reviews its change against the issue before code review (#238): in the AI Development workflows, develop answers a requirement → evidence table (`requirements`, each criterion with its `file:line` or a reason) and the Warm Up's reuse list (`reuse`), and a fix round checks the same pattern elsewhere for each finding (`siblings_checked`). A row with neither evidence nor reason goes back to develop once per round without an extra model call (the new `developer_table_gaps` template filter), and the code reviewer verifies the table instead of rebuilding it.
