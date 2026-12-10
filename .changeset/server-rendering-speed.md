---
"effect": patch
---

Faster server rendering and hydration. A Model, or props, that encode or decode at once, as most do, are read without starting a fiber. The server writes a `class` attribute, and the browser host and hydration set one, without looking its name up. Hydration avoids allocating an attribute-name list for single-attribute elements.
