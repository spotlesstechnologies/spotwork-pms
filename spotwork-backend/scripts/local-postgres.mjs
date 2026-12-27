// Runs PostgreSQL without Docker or a system install, for local development.
// Data lives in .local/postgres. Stop with Ctrl+C.
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'node:fs';

const url = new URL(process.env.DATABASE_URL ?? 'postgresql://spotwork:spotwork@localhost:5432/spotwork');
const databaseDir = process.env.LOCAL_POSTGRES_DIR ?? '.local/postgres';
const pg = new EmbeddedPostgres({
  databaseDir,
  user: url.username,
  password: url.password,
  port: Number(url.port || 5432),
  persistent: true,
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  onLog: () => {},
});
const fresh = !existsSync(`${databaseDir}/PG_VERSION`);
if (fresh) await pg.initialise();
await pg.start();
if (fresh) await pg.createDatabase(url.pathname.slice(1));
console.log(`PostgreSQL is ready on port ${url.port || 5432}`);
