---
"@craftorio/engine": patch
"@craftorio/front-ai": patch
"@craftorio/front-analyser": patch
"@craftorio/front-build": patch
"@craftorio/front-plan": patch
"@craftorio/shared": minor
"@craftorio/ui-kit": minor
---

In pt-BR the interface no longer shows hard-coded English (Night watch, Keep awake, Supervisor, Run chat, Releases, run events), every amount goes through `I18n.formatCost` with a display currency in Settings › Budget (US$ by default, R$ with a typed rate), and dates and numbers follow the interface language (#387).
