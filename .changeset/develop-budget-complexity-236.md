---
"@craftorio/desktop": patch
---

Develop's request budget follows the issue's complexity (#236): in this repository's tests-first workflows, develop's first visit gets 60 model requests at complexity 3 and above (an unknown complexity counts as 3) and 40 below 3; fix rounds keep 40.
