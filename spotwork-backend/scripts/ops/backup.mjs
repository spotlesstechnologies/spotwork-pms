// Backs up the database, and the uploaded files when they are kept in STORAGE_DIR.
//   DATABASE_URL=… BACKUP_DIR=/backups STORAGE_DIR=/data/files node scripts/ops/backup.mjs
// Keep BACKUP_DIR on an encrypted disk, and copy it to another place: it holds everything, private messages included.
import { copyFile, mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { filePath, need, sha256, took, tool } from './common.mjs';
import { fingerprint } from './fingerprint.mjs';

const url = need('DATABASE_URL');
const root = need('BACKUP_DIR');
const storage = process.env.STORAGE_DIR || null;
const keep = Number(process.env.BACKUP_KEEP ?? 14);
if (!Number.isInteger(keep) || keep < 1) throw new Error('BACKUP_KEEP must be 1 or more.');

const started = Date.now();
const name = new Date().toISOString().slice(0, 19).replace(/[:]/g, '-');
const unfinished = join(root, `${name}.unfinished`);
await mkdir(unfinished, { recursive: true });

const db = new pg.Client({ connectionString: url });
await db.connect();
let files;
let print;
try {
  // The copy, its description and the list of files are all of the same moment, while people go on working.
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const { rows: [{ snapshot }] } = await db.query('SELECT pg_export_snapshot() AS snapshot');
  [print] = await Promise.all([fingerprint(db), tool('pg_dump', ['--format=custom', '--no-owner', '--no-privileges', `--snapshot=${snapshot}`, `--file=${join(unfinished, 'database.dump')}`], url)]);
  ({ rows: files } = await db.query('SELECT "id", "sha256" FROM "StoredFile" ORDER BY "id"'));
  await db.query('COMMIT');
} finally {
  await db.end();
}
console.log(`Database copied in ${took(started)}.`);

// A file never changes once stored, so each is copied once and shared by all backups.
const missing = [];
if (storage) {
  const at = Date.now();
  let copied = 0;
  for (const { id } of files) {
    const [from, to] = [filePath(storage, id), filePath(join(root, 'files'), id)];
    if (await stat(to).catch(() => null)) continue;
    await mkdir(dirname(to), { recursive: true });
    try {
      await copyFile(from, `${to}.part`);
      await rename(`${to}.part`, to);
      copied++;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      missing.push(id);
    }
  }
  console.log(`${files.length} files, ${copied} of them new, in ${took(at)}.`);
  // Deleted by someone during the backup, or lost. A few of the first kind are normal.
  if (missing.length) console.warn(`${missing.length} files are in the database but not in ${storage}.`);
}

await writeFile(join(unfinished, 'manifest.json'), JSON.stringify({ madeAt: new Date(started), database: await sha256(join(unfinished, 'database.dump')), print, files: storage ? files : null, missing }));
// Only a complete backup has a name without "unfinished".
await rename(unfinished, join(root, name));

const all = (await readdir(root)).filter((d) => /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d$/.test(d)).sort();
for (const old of all.slice(0, -keep)) await rm(join(root, old), { recursive: true });
// SpotWork reads this, and says so when it grows old.
if (process.env.BACKUP_STATUS_FILE) await writeFile(process.env.BACKUP_STATUS_FILE, JSON.stringify({ name, finishedAt: new Date() }));
console.log(`Backup ${name} is complete after ${took(started)}. ${Math.min(all.length, keep)} are kept.`);
