# 2. Shared interface code is copied, not packaged

**Context.** Each application must build and deploy on its own, yet two copies of a design system drift apart.

**Decision.** `shared/` is the only place to edit. `scripts/sync-shared.mjs` copies it into both applications, copies are committed, and CI fails if they differ.

**Consequence.** Each folder is a complete Docker context with no private registry. If a third application appears, publish `shared/` as a package instead.
