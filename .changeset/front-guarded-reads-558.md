---
"@craftorio/shared": patch
"@craftorio/ui-kit": patch
---

The default workflow, the time zone and the Findings button get the page's state from a getter the page registers instead of reading the page global (#558); what they show is unchanged.
