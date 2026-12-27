# Shared interface code

The design system, API client, application shell and account screens used by both
web applications. **Edit here, never in `src/shared`**, then run
`node scripts/sync-shared.mjs`. CI rejects drift. See docs/adr/0002.

`lib/api-schema.ts` is generated from the backend's `openapi.json`.
