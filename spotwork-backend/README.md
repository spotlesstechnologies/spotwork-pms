# spotwork-backend

NestJS API with PostgreSQL through Prisma. Structure and rules: [../docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md).

```sh
npm ci
cp .env.example .env     # then fill in the two secrets, as the file explains
npm run generate
npm run db:local         # PostgreSQL without Docker; leave it running
npm run db:migrate && npm run build && npm run db:seed:dev
npm run dev
```

| Command | Purpose |
|---|---|
| `npm test` | Unit tests, then API tests |
| `npm run lint`, `npm run typecheck` | Static checks |
| `npm run db:migrate:dev -- --name x` | Create a migration |
| `npm run db:sync-catalog` | Write permissions and built-in roles to the database |
| `npm run openapi` | Regenerate `openapi.json`, after `npm run build` |

## A new environment

1. Provide the variables in `.env.example`. Production refuses to start without HTTPS origins, SMTP and MFA enforcement.
2. Run the `migrate` image. It applies migrations and the role catalogue.
3. Create the parent company and invite its owner, once. It refuses if any account exists:

   ```sh
   node dist/cli/bootstrap-owner.js --company "Spotless Technologies Ltd" --slug spotless \
     --email owner@company.com --first Name --last Surname
   ```

4. Start the `runtime` image. Probe `/api/v1/health/live` and `/api/v1/health/ready`.

Losing `DATA_ENCRYPTION_KEY` makes every enrolled authenticator unusable. Back it up separately from the database.
