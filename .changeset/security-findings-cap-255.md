---
"@craftorio/engine": patch
"@craftorio/shared": patch
---

Security tab (#255): a package lists its first 20 findings (by file, then line) with "Show n more" / "Show less", "Uncheck all" / "Check all", a subject of at most 3 folders and a hint to split packages over 200 findings. Electronegativity and zizmor findings name their file relative to the scanned folder (SARIF URIs decoded, relative paths, WSL and Windows paths); a code finding with no file shows its rule and title and is packaged by its rule, never under `./`.
