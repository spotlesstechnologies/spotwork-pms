// Puts a backup into an EMPTY database, and checks that all of it came back.
//   DATABASE_URL=… STORAGE_DIR=… node scripts/ops/restore.mjs /backups/2027-01-31T02-00-00
import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import pg from 'pg';
import { filePath, need, sha256, took, tool } from './common.mjs';
import { differences, fingerprint } from './fingerprint.mjs';

const url = need('DATABASE_URL');
if (!process.argv[2]) throw new Error('Say which backup to restore.');
const backup = resolve(process.argv[2]);
const storage = process.env.STORAGE_DIR || null;
const manifest = JSON.parse(await readFile(join(backup, 'manifest.json'), 'utf8'));
const dump = join(backup, 'database.dump');
if ((await sha256(dump)) !== manifest.database) throw new Error('The backup is damaged: its contents are not what was written.');

const started = Date.now();
const db = new pg.Client({ connectionString: url });
await db.connect();
try {
  const { rows: [{ count }] } = await db.query(`SELECT count(*)::int AS count FROM pg_tables WHERE schemaname = 'public'`);
  // Never over something that may still be wanted.
  if (count) throw new Error(`The database ${new URL(url).pathname.slice(1)} on ${new URL(url).hostname} is not empty. Make a new one.`);
  await tool('pg_restore', ['--no-owner', '--no-privileges', '--exit-on-error', '--single-transaction', `--dbname=${new URL(url).pathname.slice(1)}`, dump], url);
  console.log(`Database restored in ${took(started)}.`);
  await db.query('BEGIN READ ONLY');
  const wrong = differences(manifest.print, await fingerprint(db));
  await db.query('COMMIT');
  if (wrong.length) throw new Error(`The restored database is not the same:\n${wrong.join('\n')}`);
  console.log(`All ${Object.keys(manifest.print.tables).length} tables are the same as when the backup was made.`);
} finally {
  await db.end();
}

if (manifest.files && storage) {
  const known = new Set(manifest.missing);
  const bad = [];
  for (const { id, sha256: wanted } of manifest.files) {
    if (known.has(id)) continue;
    const [from, to] = [filePath(join(dirname(backup), 'files'), id), filePath(storage, id)];
    await mkdir(dirname(to), { recursive: true });
    const same = await copyFile(from, to).then(() => sha256(to), () => null);
    if (same !== wanted) bad.push(id);
  }
  if (bad.length) throw new Error(`${bad.length} files are missing or damaged, such as ${bad.slice(0, 5).join(', ')}`);
  console.log(`All ${manifest.files.length - known.size} files are the same.${known.size ? ` ${known.size} were already missing when the backup was made.` : ''}`);
} else if (manifest.files) console.warn('Files were not restored: set STORAGE_DIR.');
console.log(`Restored and checked in ${took(started)}.`);
