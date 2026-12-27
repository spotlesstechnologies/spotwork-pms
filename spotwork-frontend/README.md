# spotwork-frontend

The staff workspace, in Next.js. Needs the API running.

```sh
npm ci
API_URL=http://localhost:4000 npm run dev   # http://localhost:3000
```

| Path | Contents |
|---|---|
| `src/app` | Routes, each a thin page |
| `src/features` | The screens |
| `src/shared` | Copied from `../shared`. Do not edit here |
| `e2e` | Browser tests |

`API_URL` is read when the server runs, so one image serves every environment. After an API change
run `npm run api:types && npm run shared:sync`.
