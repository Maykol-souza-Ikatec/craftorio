---
"@craftorio/engine": patch
---

The supervisor's list of workflows fits its size limit again (#442): the clean_history step had pushed it over, so the supervisor read a clipped list; each agent's capabilities summary now leaves out the leading `tools: ` word.
