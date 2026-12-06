---
"@craftorio/engine": patch
---

A Code & Build run that implements several steps of a plan now marks every one of them in the plan's Progress table, so the plan becomes built (#342): each issue finds its row by its number, else by the step's short name in its title ("<item>: <short name>"), whose number then fills the Issue cell; an issue that matches no step is named in the record's note instead of marking another row.
