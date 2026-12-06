---
"@craftorio/engine": minor
---

Feature, fix and issue runs and sdlc-test read and record in the project's documents location (#303): a task or spec naming an item of an external documents repository is read there (agents get read access to it), its images and HTML files are the mockups, and the mockup and spec helpers (`findMockups`, `mockupSection`, `specProposal`) accept the documents' location. sdlc-test writes the Test stage's summary and status to `<docs repo>/<folder>/<item>/test.md` and pushes that repository when the project's documents push is on. Projects with documents in their own `docs/work` are unchanged.
