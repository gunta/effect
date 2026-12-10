---
"effect": patch
---

Faster lists in `BrowserHost`. Rows of one shape are built by copying the first row's nodes and writing only the attributes and text that differ, and a copied row makes its records below the root on its first patch, so a long list keeps a few objects per row. A row whose nodes something other than the runtime changed is built again when it's patched. Two rows that trade places are moved without diffing the list, rows that `h.lazy` gives back unchanged are kept without a patch, and controlled properties are set again on kept nodes only once the tree has set one. Sibling child components of one component whose views have the same plain shape are built from a copy of the first one's nodes as well.
