---
"@craftorio/contract": minor
"@craftorio/engine": minor
---

Local issues have their own identity (#207): a local issue is `{ number, local: true }`, shown and keyed "L-<n>", and never matches the platform's issue or pull request with the same number. Issue refs accept `local` (`runs:start`, `backlog:save-doc`), and the Product Owner's selection and answer take issue keys (the platform's number, or "L-<n>").
