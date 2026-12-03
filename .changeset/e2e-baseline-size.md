---
"@craftorio/engine": patch
---

The E2E visual baselines of an element (the Backlog Board, the Documents editor, the hours heatmap…) tolerate a size off by up to 2 px: a box at a fractional position measured 1391 px against its 1390 px baseline with the same content. The pixel limit (maxDiffPixelRatio 0.02) does not change.
