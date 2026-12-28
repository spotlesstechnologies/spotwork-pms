// Many people at once, against a stack that holds only test data.
//   node scripts/load-test.mjs --people 100 --seconds 60 [--api http://localhost:4100]
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { api: { type: 'string', default: 'http://localhost:4100' }, people: { type: 'string', default: '50' }, seconds: { type: 'string', default: '45' }, password: { type: 'string', default: 'violet-harbour-lantern-42' } } });
const host = new URL(values.api).hostname;
// It writes, and it is a flood. Never at something people use.
if (!['localhost', '127.0.0.1'].includes(host) && process.env.LOAD_TEST_HOST !== host) throw new Error(`Only for a test system. If ${host} is one, set LOAD_TEST_HOST=${host}.`);
const base = `${values.api}/api/v1`;
// Without the three that `db:seed:dev` gives other addresses.
const NAMES = ['ngozi', 'halima', 'folake', 'ibrahim', 'chidi', 'amara', 'seun', 'zainab', 'bola', 'emeka', 'yetunde', 'musa'];
const rnd = (from) => from[Math.floor(Math.random() * from.length)];
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

const times = new Map();
const failures = new Map();
let measuring = false;
async function call(token, name, path, options = {}) {
  const at = performance.now();
  let status = 0;
  let body;
  try {
    const res = await fetch(base + path, { ...options, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, signal: AbortSignal.timeout(30_000) });
    status = res.status;
    body = await res.json().catch(() => null);
  } catch {
    // No answer counts as status 0.
  }
  if (measuring) {
    times.set(name, [...(times.get(name) ?? []), performance.now() - at]);
    if (!status || status >= 400) failures.set(`${name}: ${status || 'no answer'}`, (failures.get(`${name}: ${status || 'no answer'}`) ?? 0) + 1);
  }
  return { status, body };
}

// Signing in is slow on purpose, so everyone does that beforehand, and people share the accounts there are.
const tokens = [];
for (const name of NAMES) {
  const { status, body } = await call(null, 'sign in', '/auth/login', { method: 'POST', body: JSON.stringify({ email: `${name}@spotwork.example`, password: values.password, client: 'WORKSPACE' }) });
  if (status !== 200) throw new Error(`${name} could not sign in: ${status} ${body?.code ?? ''}`);
  const projects = (await call(body.accessToken, 'projects', '/projects')).body?.items ?? [];
  const channels = (await call(body.accessToken, 'channels', '/chat/channels')).body?.items ?? [];
  tokens.push({ token: body.accessToken, projects, channels });
}

/** What people do most, more often than what they do sometimes. */
const today = new Date().toISOString().slice(0, 10);
const STEPS = [
  [6, (p) => call(p.token, 'my tasks', '/tasks')],
  [4, (p) => call(p.token, 'notifications', '/notifications')],
  [4, (p) => call(p.token, 'projects', '/projects')],
  [4, (p) => p.projects.length && call(p.token, 'one project', `/projects/${rnd(p.projects).id}`)],
  [4, (p) => p.projects.length && call(p.token, 'board', `/projects/${rnd(p.projects).id}/board`)],
  [5, (p) => call(p.token, 'channels', '/chat/channels')],
  [5, (p) => p.channels.length && call(p.token, 'read messages', `/chat/channels/${rnd(p.channels).id}/messages`)],
  [2, (p) => call(p.token, 'calendar', `/events?from=${today}&to=${today}`)],
  [1, (p) => call(p.token, 'search', '/tasks?search=address')],
].flatMap(([often, step]) => Array.from({ length: often }, () => step));

const people = Number(values.people);
const until = Date.now() + Number(values.seconds) * 1000;
console.log(`${people} people for ${values.seconds} s at ${values.api}`);
measuring = true;
const began = Date.now();
await Promise.all(
  Array.from({ length: people }, async (_, i) => {
    const person = tokens[i % tokens.length];
    await pause(Math.random() * 2000);
    // One to three seconds of reading between two clicks.
    while (Date.now() < until) {
      await rnd(STEPS)(person);
      await pause(1000 + Math.random() * 2000);
    }
  }),
);
const seconds = (Date.now() - began) / 1000;
const at = (sorted, part) => Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * part))]);
const all = [];
console.log(`\n${'request'.padEnd(16)}${'count'.padStart(7)}${'middle'.padStart(9)}${'95%'.padStart(8)}${'slowest'.padStart(9)}   (ms)`);
for (const [name, list] of [...times].sort()) {
  const sorted = list.sort((a, b) => a - b);
  all.push(...sorted);
  console.log(`${name.padEnd(16)}${String(list.length).padStart(7)}${String(at(sorted, 0.5)).padStart(9)}${String(at(sorted, 0.95)).padStart(8)}${String(at(sorted, 1)).padStart(9)}`);
}
all.sort((a, b) => a - b);
const failed = [...failures.values()].reduce((a, b) => a + b, 0);
console.log(`\n${all.length} requests, ${(all.length / seconds).toFixed(0)} a second. Middle ${at(all, 0.5)} ms, 95% under ${at(all, 0.95)} ms, ${failed} failed.`);
for (const [what, n] of failures) console.log(`  ${what}, ${n} times`);
process.exitCode = failed > all.length / 1000 || at(all, 0.95) > 1000 ? 1 : 0;
