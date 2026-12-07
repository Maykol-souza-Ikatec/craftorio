---
"@craftorio/contract": minor
"@craftorio/engine": minor
"@craftorio/front-plan": minor
"@craftorio/shared": minor
"@craftorio/ui-kit": minor
---

Mockups can be frozen and linked to a document (#346). "Freeze vN" needs the UI kit; afterwards the issues drawer is offered, never forced: "Freeze without creating issues now" keeps the version frozen and makes the next step "Start a run" or "Prepare the issues for this screen", which stays reachable from More. More › "Link to a document" opens a picker of the project's documents (title, Intent/Spec, stage): a spec lists its screens plus "New screen in this spec" with requirement chips, an intent takes the mockup as a visual reference, and an accepted spec takes the link as a change to review. The linked menu starts with "Linked to: Spec X · screen Y", then "Change the link…" and "Unlink" (with Undo); a newer mockup version marks the link outdated.
