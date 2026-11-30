---
"@craftorio/contract": minor
"@craftorio/engine": minor
"@craftorio/front-plan": minor
"@craftorio/shared": minor
---

Mockups: the designer's provider and model are selectable (#194). `mockups:create-screen`, `mockups:recreate` and `mockups:chat` take `provider` and `model` (default Claude + Fable 5.2, `claude-fable-5-2`), passed to the mockup-generate run as `designer_provider` / `designer_model` and recorded on the screen (`mockups:list` `designer_provider` / `designer_model`); `mockups:estimate` prices the chosen model. The mockup-generate workflow offers Grok Build and creates new screens with Fable 5.2 by default.
