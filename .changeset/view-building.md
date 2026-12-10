---
"effect": patch
---

Views build faster and keep fewer objects. Elements that hold only a class share one attribute record per class, an empty element with only shared attributes is one node for every row, and a builder keeps its seldom-set fields (`eventOptions`, `refKey`, `mount`, `owned`, `hooks`, `removals`) in one record its copies share.

`h.id` and `p.id` keep the escaped path of each instance they were asked for, so an id costs its name and key only.
