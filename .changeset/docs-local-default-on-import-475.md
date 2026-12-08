---
"@craftorio/front-build": minor
"@craftorio/shared": patch
---

Importing a project keeps its documents local by default (#475): the wizard's documents question opens with **Local only** picked, so Craftorio never commits intents, specs and plans into a repository you imported unless you choose it. Each answer now says what it commits where. A project Craftorio creates still defaults to **This repository**; existing projects keep their current location, and Project Settings › Documents still moves them at any time.
