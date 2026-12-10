---
"@craftorio/engine": patch
---

On Windows, every agent (read-only reviewers too) is told to read files as UTF-8 in PowerShell (`Get-Content -Raw -Encoding UTF8`) (#353): Windows PowerShell 5.1 showed accented text from valid UTF-8 documents as mojibake, and the write-doc reviewer scored it down as corrupted.
