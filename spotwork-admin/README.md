# spotwork-admin

The executive and administration portal, in Next.js. Needs the API running.

```sh
npm ci
API_URL=http://localhost:4000 npm run dev   # http://localhost:3001
```

Signing in needs a role with `admin.access` and multi-factor authentication. Each screen appears
only to people whose permissions allow it, and the API enforces the same rules.

The layout matches [spotwork-frontend](../spotwork-frontend/README.md). `src/features` holds the
screens; `form-dialog.tsx` and `pickers.tsx` are the building blocks for new ones.
