---
"@craftorio/contract": minor
"@craftorio/engine": minor
---

Security packages carry a `state` (`open` | `fixed`, #208): a package whose findings no tool reports any more is shown as fixed and its planned roadmap item is skipped. Workflow transitions accept `message:` (logged; the end message of a failed end), and `pr_monitor` without a pull/merge request URL fails at once with the reason instead of waiting.
