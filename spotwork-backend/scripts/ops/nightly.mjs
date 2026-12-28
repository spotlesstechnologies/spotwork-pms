// Makes a backup every day at BACKUP_AT (UTC, 02:00 if not set). If one fails, it is tried again each hour.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const at = process.env.BACKUP_AT || '02:00';
if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(at)) throw new Error('BACKUP_AT must be a time such as 02:00.');
const script = fileURLToPath(new URL('backup.mjs', import.meta.url));
const run = () => new Promise((done) => spawn(process.execPath, [script], { stdio: 'inherit' }).on('exit', (code) => done(code === 0)));

for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => process.exit(0));
for (;;) {
  const next = new Date();
  next.setUTCHours(Number(at.slice(0, 2)), Number(at.slice(3)), 0, 0);
  if (next <= new Date()) next.setUTCDate(next.getUTCDate() + 1);
  console.log(`The next backup is at ${next.toISOString()}.`);
  await new Promise((r) => setTimeout(r, next - Date.now()));
  while (!(await run())) {
    console.error('The backup failed. Trying again in an hour.');
    await new Promise((r) => setTimeout(r, 3_600_000));
  }
}
