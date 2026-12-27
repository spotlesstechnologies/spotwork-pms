import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    templateUrl: string;
  }
}

const freePort = () =>
  new Promise<number>((resolve) => {
    const server = createServer().listen(0, () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });

/**
 * A throwaway server from the embedded-postgres binaries. Driven with pg_ctl
 * rather than that package's own API, whose forced kill can orphan server
 * processes on Windows.
 */
async function startServer() {
  const platform = process.platform === 'win32' ? 'windows' : process.platform;
  const { initdb, pg_ctl } = (await import(`@embedded-postgres/${platform}-${process.arch}`)) as {
    initdb: string;
    pg_ctl: string;
  };
  const root = await mkdtemp(join(tmpdir(), 'spotwork-pg-'));
  const data = join(root, 'data');
  const passwordFile = join(root, 'password');
  await writeFile(passwordFile, 'test');
  const port = await freePort();
  execFileSync(
    initdb,
    ['-D', data, '-U', 'test', '-A', 'scram-sha-256', `--pwfile=${passwordFile}`, '-E', 'UTF8', '--locale=C', '--no-sync'],
    { stdio: 'ignore' },
  );
  // Durability is pointless for data that lives for a minute.
  const options = `-p ${port} -c fsync=off -c synchronous_commit=off -c full_page_writes=off`;
  execFileSync(pg_ctl, ['start', '-w', '-D', data, '-l', join(root, 'log'), '-o', options], { stdio: 'ignore' });

  const url = `postgresql://test:test@localhost:${port}`;
  const client = new pg.Client({ connectionString: `${url}/postgres` });
  await client.connect();
  await client.query('CREATE DATABASE template_spotwork');
  await client.end();
  return {
    templateUrl: `${url}/template_spotwork`,
    stop: async () => {
      spawnSync(pg_ctl, ['stop', '-w', '-m', 'fast', '-D', data], { stdio: 'ignore' });
      await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    },
  };
}

/**
 * Prepares one migrated template database, which test files then clone.
 * CI sets TEST_DATABASE_URL to a service container; elsewhere a server is
 * started here, so no local install is needed.
 */
export default async function setup(project: TestProject) {
  const external = process.env.TEST_DATABASE_URL;
  const { templateUrl, stop } = external ? { templateUrl: external, stop: async () => {} } : await startServer();
  try {
    prisma(['migrate', 'deploy'], templateUrl);
  } catch (error) {
    await stop();
    throw error;
  }
  project.provide('templateUrl', templateUrl);
  return stop;
}

export function prisma(args: string[], databaseUrl: string): string {
  return execFileSync(process.execPath, ['node_modules/prisma/build/index.js', ...args], {
    env: { ...process.env, DATABASE_URL: databaseUrl, PRISMA_HIDE_UPDATE_MESSAGE: '1' },
    encoding: 'utf8',
    stdio: 'pipe',
  });
}
