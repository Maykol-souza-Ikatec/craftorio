---
"@craftorio/engine": patch
"@craftorio/shared": patch
"@craftorio/front-plan": patch
---

Documents say what went wrong and how to recover (#569): a plan whose issues could not be created (for example, the CLI is signed out) stops at a gate with the reason and "sign in, then try again", and trying again creates only the missing issues instead of ending as a success; a note the text already covers closes with "the text already says this" instead of a raw git error; an undo blocked by a later change names that change in your language, with "Open that change"; every change counted "to review" can be reached, translation-only ones included; and notes anchored by the rubric's criterion (`intent-outcome`, `intent-reach`) land in their section.
