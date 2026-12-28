// Starts the whole platform locally: PostgreSQL, API, workspace and admin portal.
//   node scripts/dev.mjs          development servers with live reload
//   node scripts/dev.mjs --e2e    built applications on a fresh, disposable database
import { spawn, spawnSync } from 'node:child_process';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { appendFileSync, cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

const root = join(import.meta.dirname, '..');
const backend = join(root, 'spotwork-backend');
const e2e = process.argv.includes('--e2e');
// The test stack has its own ports, so it can run beside a development one.
const ports = e2e ? { workspace: 3100, admin: 3101, api: 4100 } : { workspace: 3000, admin: 3001, api: 4000 };
const url = (port) => `http://localhost:${port}`;
const children = [];

function run(cwd, command, env = {}) {
  const result = spawnSync(command, { cwd, shell: true, stdio: 'inherit', env: { ...process.env, ...env } });
  if (result.status !== 0) stop(`"${command}" failed in ${cwd}`);
}

function start(cwd, command, args, env = {}) {
  const child = spawn(command, args, { cwd, stdio: 'inherit', env: { ...process.env, ...env } });
  child.on('exit', (code) => stopping || stop(`${args.at(-1)} exited with code ${code}`));
  children.push(child);
}

let stopping = false;
function stop(reason) {
  if (reason) console.error(reason);
  stopping = true;
  for (const child of children) child.kill();
  process.exit(reason ? 1 : 0);
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());

const reachable = (port) =>
  new Promise((resolve) => {
    const socket = connect(port, 'localhost', () => {
      socket.destroy();
      resolve(true);
    }).on('error', () => resolve(false));
  });
async function waitFor(port, what) {
  for (let i = 0; i < 240; i++) {
    if (await reachable(port)) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  stop(`${what} did not start on port ${port}`);
}

for (const app of ['spotwork-backend', 'spotwork-frontend', 'spotwork-admin']) {
  // An update may add packages, so what was installed is compared with what is asked for now.
  const wanted = readFileSync(join(root, app, 'package-lock.json'), 'utf8');
  const installed = join(root, app, 'node_modules/.spotwork-lock.json');
  if (existsSync(installed) && readFileSync(installed, 'utf8') === wanted) continue;
  console.log(`Installing the packages of ${app}. This can take a few minutes.`);
  run(join(root, app), 'npm ci --no-audit --no-fund');
  writeFileSync(installed, wanted);
}

const envFile = join(backend, '.env');
if (!existsSync(envFile)) {
  const text = readFileSync(join(backend, '.env.example'), 'utf8')
    .replace(/^JWT_SECRET=$/m, `JWT_SECRET=${randomBytes(48).toString('base64url')}`);
  writeFileSync(envFile, text);
  console.log('Created spotwork-backend/.env with a new local secret.');
}
if (!parseEnv(readFileSync(envFile, 'utf8')).VAPID_PUBLIC_KEY) {
  // Signs browser notifications. The last line for a name wins, so the empty ones of the example may stay.
  const { x, y, d } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ format: 'jwk' });
  const point = Buffer.concat([Buffer.from([4]), Buffer.from(x, 'base64url'), Buffer.from(y, 'base64url')]);
  appendFileSync(envFile, `\nVAPID_PUBLIC_KEY=${point.toString('base64url')}\nVAPID_PRIVATE_KEY=${d}\n`);
}
const env = parseEnv(readFileSync(envFile, 'utf8'));
if (e2e) {
  // Separate data and port, so end-to-end runs never touch development records.
  Object.assign(env, {
    DATABASE_URL: 'postgresql://spotwork:spotwork@localhost:5499/spotwork',
    LOCAL_POSTGRES_DIR: '.local/postgres-e2e',
    RATE_LIMIT_AUTH: '500',
    LOG_LEVEL: 'warn',
    STORAGE_DIR: '.local/files-e2e',
    PORT: String(ports.api),
    // Never the real one, whatever key the .env of this machine has.
    ANTHROPIC_API_KEY: 'only-for-tests',
    ANTHROPIC_BASE_URL: 'http://127.0.0.1:4199',
    WORKSPACE_URL: url(ports.workspace),
    ADMIN_URL: url(ports.admin),
  });
  for (const old of ['postgres-e2e', 'files-e2e']) rmSync(join(backend, '.local', old), { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}

const dbPort = Number(new URL(env.DATABASE_URL).port || 5432);
if (!(await reachable(dbPort))) {
  start(backend, process.execPath, ['scripts/local-postgres.mjs'], env);
  await waitFor(dbPort, 'PostgreSQL');
  // The port opens a moment before the first database has been created.
  await new Promise((r) => setTimeout(r, 1500));
}
if (!existsSync(join(backend, 'src/generated/prisma')) || !e2e) run(backend, 'npx prisma generate');
run(backend, 'npx prisma migrate deploy', env);
if (!e2e || !existsSync(join(backend, 'dist/main.js'))) run(backend, 'npx nest build');
run(backend, `node dist/cli/seed-dev.js${e2e ? '' : ' --demo-sign-ins'}`, env);

const next = (app, port) => {
  const cwd = join(root, app);
  const bin = 'node_modules/next/dist/bin/next';
  if (e2e && !existsSync(join(cwd, '.next/standalone/server.js'))) run(cwd, 'npx next build');
  if (e2e) {
    // Exactly what the container runs.
    cpSync(join(cwd, '.next/static'), join(cwd, '.next/standalone/.next/static'), { recursive: true });
    if (existsSync(join(cwd, 'public'))) cpSync(join(cwd, 'public'), join(cwd, '.next/standalone/public'), { recursive: true });
    start(cwd, process.execPath, ['.next/standalone/server.js'], { PORT: port, HOSTNAME: '0.0.0.0', API_URL: url(ports.api) });
  } else {
    start(cwd, process.execPath, [bin, 'dev', '-p', String(port)], { API_URL: url(ports.api) });
  }
};
if (e2e) start(root, process.execPath, ['scripts/fake-claude.mjs'], { PORT: '4199' });
start(backend, process.execPath, e2e ? ['dist/main.js'] : ['node_modules/@nestjs/cli/bin/nest.js', 'start', '--watch'], env);
next('spotwork-frontend', ports.workspace);
next('spotwork-admin', ports.admin);
await Promise.all([waitFor(ports.api, 'API'), waitFor(ports.workspace, 'Workspace'), waitFor(ports.admin, 'Admin portal')]);
console.log(`
SpotWork is running.
  Workspace     ${url(ports.workspace)}
  Admin portal  ${url(ports.admin)}
  API docs      ${url(ports.api)}/api/docs
${e2e ? 'Test accounts: any name in spotwork-backend/src/cli/dev-data.ts, such as adaeze@spotwork.example.' : `Sign-ins (password "Testing123!"):
  ceo@spotwork.com  admin@spotwork.com  employee@spotwork.com`}
Email is written to spotwork-backend/.local/mail. Press Ctrl+C to stop.`);
