---
"effect": minor
---

Add `h.list(items, { key, selected }, render)`, which builds a row again only when its item, compared with `===`, or whether it's the selected one changes. It tells the runtime which rows changed, where rows were inserted or removed, or which two traded places, so a render that changes a few rows of a long list patches and moves those only. `key` must name an item the same way on every render.
