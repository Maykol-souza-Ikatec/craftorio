---
"@craftorio/contract": minor
"@craftorio/engine": minor
"@craftorio/front-plan": minor
"@craftorio/shared": minor
---

Documents editor: each open decision of a document shows as an option card ("Recommended" marked, "Other" with free text); the focus moves to the next unanswered decision, one control accepts every recommendation, and "Record N decisions" sends every answer to the writer in one pass (#327). `run:request-edit` takes the `decisions` and write-doc's edit step renders them with its `decisions_prompt`; the commit that records them enters the change review as reviewed, and the document lint accepts an answered decision (`**Chosen:**` / `**Escolhido:**`).
