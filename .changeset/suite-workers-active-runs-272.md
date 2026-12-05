---
"@craftorio/engine": minor
---

A suite step's test workers follow the runs active when it starts (#272): a run alone in the engine gets every machine test worker, two active runs get half each (bounded by the configured concurrent runs). A manual test workers setting still wins, and the suite log's header says how many workers it got and why (`# workers: 4 workers (alone in the engine)`).
