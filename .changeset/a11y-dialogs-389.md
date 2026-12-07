---
"@craftorio/ui-kit": patch
"@craftorio/front-build": patch
"@craftorio/front-ai": patch
"@craftorio/front-plan": patch
"@craftorio/desktop": patch
"@craftorio/web": patch
---

Every modal is a labelled dialog that takes the focus, keeps Tab inside, closes on Esc and returns the focus to the button that opened it, one layer at a time (opening New project, New agent or New skill closes the Start drawer); Backlog rows open from the keyboard, agent cards are buttons, New project's sources are radios with none pre-selected, Setup shows the empty state instead of opening the wizard by itself, and Setup's Next shows its focus ring (#389).
