import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { join } from 'node:path';

export function need(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name} first.`);
  return value;
}

/** Runs pg_dump or pg_restore. The password goes in the environment, where a list of processes does not show it. */
export function tool(name, args, url) {
  const u = new URL(url);
  const env = {
    ...process.env,
    PGHOST: u.hostname,
    PGPORT: u.port || '5432',
    PGUSER: decodeURIComponent(u.username),
    PGPASSWORD: decodeURIComponent(u.password),
    PGDATABASE: u.pathname.slice(1),
    ...(u.searchParams.get('sslmode') ? { PGSSLMODE: u.searchParams.get('sslmode') } : {}),
  };
  return new Promise((done, failed) => {
    const child = spawn(join(process.env.PG_BIN ?? '', name), args, { env, stdio: ['ignore', 'inherit', 'inherit'] });
    child.on('error', (e) => failed(e.code === 'ENOENT' ? new Error(`${name} is not installed. Set PG_BIN to its folder.`) : e));
    child.on('exit', (code) => (code === 0 ? done() : failed(new Error(`${name} ended with code ${code}`))));
  });
}

export async function sha256(path) {
  const hash = createHash('sha256');
  for await (const part of createReadStream(path)) hash.update(part);
  return hash.digest('hex');
}

/** The same place inside a folder as src/files/storage.ts uses. */
export const filePath = (root, id) => join(root, id.slice(-2), id);

export const took = (since) => `${((Date.now() - since) / 1000).toFixed(1)} s`;
