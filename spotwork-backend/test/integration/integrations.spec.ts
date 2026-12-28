import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { WorkEventsService } from '../../src/integrations/work-events.service.js';
import { createTestApp, type TestApp } from '../support/app.js';

type Caller = Awaited<ReturnType<TestApp['as']>>;
type Sent = { url: string; headers: Record<string, string>; body: any; raw: string };
let t: TestApp;
let admin: Caller, seun: Caller, chidi: Caller, bola: Caller;
let project: { id: string; key: string; organisationId: string };
let events: WorkEventsService;
let sent: Sent[];
let answer: { status: number | null; error: string };

beforeAll(async () => {
  t = await createTestApp();
  [admin, seun, chidi, bola] = await Promise.all([t.as('tunde'), t.as('seun'), t.as('chidi'), t.as('bola')]);
  project = await t.prisma.project.findFirstOrThrow({ where: { archivedAt: null, members: { some: { userId: t.userId('seun'), role: 'MEMBER' } }, NOT: { members: { some: { userId: t.userId('bola') } } } }, select: { id: true, key: true, organisationId: true } });
  events = t.app.get(WorkEventsService);
  // Nothing leaves this computer in a test.
  Object.assign(events, { send: (url: string, headers: Record<string, string>, raw: string) => (sent.push({ url, headers, raw, body: JSON.parse(raw) }), Promise.resolve(answer)) });
  await events.run();
});
afterAll(() => t.close());
beforeEach(() => {
  sent = [];
  answer = { status: 200, error: '' };
});

const newTask = async (title: string, more: object = {}) => (await chidi.post(`/projects/${project.id}/tasks`, { title, ...more }).expect(201)).body;
const newHook = async (more: object = {}) => (await admin.post('/integrations/webhooks', { name: 'Reporting', url: 'https://hooks.example.com/x', organisationId: project.organisationId, projectId: project.id, events: ['task.created', 'task.status'], ...more }).expect(201)).body;
const due = () => t.prisma.webhookDelivery.updateMany({ where: { state: 'WAITING' }, data: { nextAt: new Date(0) } });

describe('webhooks', () => {
  it('sends what was chosen, signed, and only from its own project', async () => {
    const hook = await newHook();
    const { body: { secret } } = await admin.post(`/integrations/webhooks/${hook.id}/secret`, { renew: false }).expect(200);
    const task = await newTask('Send receipts');
    await chidi.patch(`/tasks/${task.id}`, { priority: 'HIGH' }).expect(200);
    const { departmentId } = await t.prisma.project.findUniqueOrThrow({ where: { id: project.id } });
    const { body: other } = await chidi.post('/projects', { organisationId: project.organisationId, departmentId, key: 'HOOK', name: 'Another project' }).expect(201);
    await chidi.post(`/projects/${other.id}/tasks`, { title: 'Not for this address' }).expect(201);
    await events.run();
    expect(sent).toHaveLength(1);
    const { url, headers, body, raw } = sent[0]!;
    expect(url).toBe('https://hooks.example.com/x');
    expect(body).toMatchObject({ event: 'task.created', actor: 'Chidi Okafor', project: { key: project.key }, task: { title: 'Send receipts', ref: task.ref } });
    expect(headers['x-spotwork-delivery']).toBe(body.id);
    const [, seconds, signature] = /^t=(\d+),v1=(\w+)$/.exec(headers['x-spotwork-signature']!)!;
    expect(signature).toBe(createHmac('sha256', secret).update(`${seconds}.${raw}`).digest('hex'));
    // Once is enough.
    await events.run();
    expect(sent).toHaveLength(1);
    const { body: list } = await admin.get('/integrations/webhooks').expect(200);
    expect(list.items.find((w: any) => w.id === hook.id).lastDeliveredAt).not.toBeNull();
    await admin.delete(`/integrations/webhooks/${hook.id}`).expect(204);
  });

  it('tries again later, then gives up, and can be sent again by hand', async () => {
    const hook = await newHook();
    answer = { status: 500, error: 'It answered with 500.' };
    await newTask('Will not arrive');
    await events.run();
    const deliveries = async () => (await admin.get(`/integrations/webhooks/${hook.id}/deliveries`).expect(200)).body.items;
    expect(await deliveries()).toMatchObject([{ state: 'WAITING', tries: 1, status: 500, error: 'It answered with 500.' }]);
    await events.run();
    expect(sent).toHaveLength(1);
    for (let i = 0; i < 4; i++) {
      await due();
      await events.run();
    }
    const [given] = await deliveries();
    expect(given).toMatchObject({ state: 'FAILED', tries: 5, nextAt: null });
    expect(new Set(sent.map((s) => s.body.id)).size).toBe(1);
    answer = { status: 200, error: '' };
    await admin.post(`/integrations/webhooks/${hook.id}/deliveries/${given.id}/again`).expect(204);
    await events.run();
    expect(await deliveries()).toMatchObject([{ state: 'DELIVERED' }]);
    await admin.post(`/integrations/webhooks/${hook.id}/deliveries/${given.id}/again`).expect(409);
    await admin.delete(`/integrations/webhooks/${hook.id}`).expect(204);
  });

  it('is switched off after ten failures in a row, and whoever made it is told', async () => {
    const hook = await newHook();
    answer = { status: null, error: 'The other side refused the connection.' };
    await t.prisma.webhook.update({ where: { id: hook.id }, data: { failures: 9 } });
    await t.prisma.webhookDelivery.create({ data: { webhookId: hook.id, event: 'task.created', body: {}, tries: 4 } });
    await events.run();
    expect((await t.prisma.webhook.findUniqueOrThrow({ where: { id: hook.id } })).enabled).toBe(false);
    expect(await t.prisma.notification.count({ where: { userId: t.userId('tunde'), title: { contains: 'was switched off' } } })).toBe(1);
    sent = [];
    await newTask('Not sent');
    await events.run();
    expect(sent).toEqual([]);
    await admin.delete(`/integrations/webhooks/${hook.id}`).expect(204);
  });

  it('gives a test message its own answer, without counting it', async () => {
    const hook = await newHook();
    answer = { status: 404, error: 'It answered with 404.' };
    await admin.post(`/integrations/webhooks/${hook.id}/test`).expect(204);
    await events.run();
    expect(sent[0]!.body).toMatchObject({ event: 'test' });
    expect((await admin.get(`/integrations/webhooks/${hook.id}/deliveries`)).body.items[0]).toMatchObject({ state: 'FAILED', status: 404 });
    expect((await t.prisma.webhook.findUniqueOrThrow({ where: { id: hook.id } })).failures).toBe(0);
    await admin.delete(`/integrations/webhooks/${hook.id}`).expect(204);
  });

  it('refuses addresses inside the network, and people without the permission', async () => {
    const body = { name: 'Bad', organisationId: project.organisationId, events: ['task.created'] };
    for (const url of ['http://example.com', 'https://169.254.169.254/latest', 'https://localhost/', 'https://db.internal/']) await admin.post('/integrations/webhooks', { ...body, url }).expect(400);
    await chidi.post('/integrations/webhooks', { ...body, url: 'https://hooks.example.com' }).expect(403);
    await seun.get('/integrations/webhooks').expect(403);
  });

  it('makes a new secret when the address changes', async () => {
    const hook = await newHook();
    const secret = async (renew = false) => (await admin.post(`/integrations/webhooks/${hook.id}/secret`, { renew }).expect(200)).body.secret;
    const first = await secret();
    expect(await secret()).toBe(first);
    await admin.patch(`/integrations/webhooks/${hook.id}`, { url: 'https://other.example.com/' }).expect(200);
    const second = await secret();
    expect(second).not.toBe(first);
    expect(await secret(true)).not.toBe(second);
    const looked = await t.prisma.auditLog.findMany({ where: { resourceId: hook.id } });
    expect(JSON.stringify(looked)).not.toContain(second);
    expect(looked.filter((a) => a.action === 'webhook.secret_viewed')).toHaveLength(3);
    await admin.delete(`/integrations/webhooks/${hook.id}`).expect(204);
  });
});

describe('keys for programs', () => {
  const newKey = async (by: Caller, readOnly: boolean) => (await by.post('/integrations/keys', { name: 'Script', readOnly, days: 30 }).expect(201)).body;
  const using = (key: string) => (method: 'get' | 'post' | 'patch' | 'delete', path: string, body?: object) => t.http()[method](`/api/v1${path}`).set('Authorization', `Bearer ${key}`).send(body);

  it('may do what its person may, and no more', async () => {
    const { key, id } = await newKey(seun, true);
    const call = using(key);
    const { body } = await call('get', '/projects').expect(200);
    expect(body.items.map((p: any) => p.id).sort()).toEqual((await seun.get('/projects')).body.items.map((p: any) => p.id).sort());
    expect((await call('post', `/projects/${project.id}/tasks`, { title: 'x' }).expect(403)).body.code).toBe('KEY_NOT_ALLOWED');
    const row = await t.prisma.apiKey.findUniqueOrThrow({ where: { id } });
    expect(row.lastUsedAt).not.toBeNull();
    expect(JSON.stringify(row)).not.toContain(key);
  });

  it('never reaches private words, sign-in, or other keys', async () => {
    const { key } = await newKey(admin, false);
    for (const path of ['/chat/channels', '/notes', '/ai/conversations', '/auth/me', '/integrations/keys', '/integrations/webhooks', '/employees', '/requests', '/leave/mine', '/whiteboards', '/notifications', '/tasks/../chat/channels', '/CHAT/channels']) {
      const res = await using(key)('get', path);
      expect([403, 404], path).toContain(res.status);
    }
    await using(key)('post', '/integrations/keys', { name: 'Another', readOnly: false, days: 30 }).expect(403);
  });

  it('writes when it was made to, and the audit log says that a key did', async () => {
    const { key } = await newKey(seun, false);
    const { body } = await using(key)('post', `/projects/${project.id}/tasks`, { title: 'From a script' }).expect(201);
    expect(body.title).toBe('From a script');
    const chidis = await newKey(chidi, false);
    await using(chidis.key)('patch', `/projects/${project.id}`, { description: 'Changed by a script' }).expect(200);
    expect(await t.prisma.auditLog.findFirst({ where: { resourceId: project.id }, orderBy: { id: 'desc' } })).toMatchObject({ actorId: t.userId('chidi'), metadata: { viaKey: 'Script' } });
  });

  it('stops when it is ended, runs out, or its person is suspended', async () => {
    const { key, id } = await newKey(seun, true);
    const call = using(key);
    await bola.delete(`/integrations/keys/${id}`).expect(404);
    await t.prisma.user.update({ where: { id: t.userId('seun') }, data: { status: 'SUSPENDED' } });
    await call('get', '/projects').expect(401);
    await t.prisma.user.update({ where: { id: t.userId('seun') }, data: { status: 'ACTIVE' } });
    await call('get', '/projects').expect(200);
    await t.prisma.apiKey.update({ where: { id }, data: { expiresAt: new Date(0) } });
    await call('get', '/projects').expect(401);
    const second = await newKey(seun, true);
    expect((await admin.get('/integrations/keys?view=all').expect(200)).body.items.map((k: any) => k.id)).toContain(second.id);
    await seun.get('/integrations/keys?view=all').expect(403);
    await admin.delete(`/integrations/keys/${second.id}`).expect(204);
    await using(second.key)('get', '/projects').expect(401);
    await using('sw_made-up')('get', '/projects').expect(401);
    expect(await t.prisma.notification.count({ where: { userId: t.userId('seun'), title: { startsWith: 'A key for programs was made' } } })).toBeGreaterThan(0);
  });
});

describe('repositories', () => {
  const connect = async (host: string) => {
    const { body } = await chidi.post('/integrations/repositories', { projectId: project.id, host }).expect(201);
    const { body: { secret } } = await chidi.post(`/integrations/repositories/${body.id}/secret`, { renew: false }).expect(200);
    return { ...body, secret };
  };
  const github = (c: { address: string; secret: string }, event: string, body: object, secret = c.secret) => {
    const raw = JSON.stringify(body, null, 1);
    return t.http().post(c.address).set({ 'content-type': 'application/json', 'x-github-event': event, 'x-hub-signature-256': `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}` }).send(raw);
  };
  const repository = { full_name: 'spotless/eat' };
  const commit = (n: string, message: string) => ({ id: n.repeat(40), message, url: 'https://github.com/spotless/eat/commit/1', timestamp: '2027-01-04T10:00:00+01:00', author: { name: 'Seun' } });

  it('is connected by its first genuine message, and shows commits on the tasks they name', async () => {
    const [task, another] = [await newTask('Login'), await t.prisma.task.findFirstOrThrow({ where: { projectId: { not: project.id } }, include: { project: true } })];
    const c = await connect('GITHUB');
    expect(c).toMatchObject({ repository: null, connectedAt: null });
    await github(c, 'ping', { repository }, 'wrong').expect(401);
    expect((await seun.get(`/integrations/repositories?projectId=${project.id}`)).body.items[0].connectedAt).toBeNull();
    await github(c, 'ping', { repository }).expect(204);
    expect((await seun.get(`/integrations/repositories?projectId=${project.id}`)).body.items[0]).toMatchObject({ repository: 'spotless/eat' });

    const push = { ref: 'refs/heads/main', repository, commits: [commit('a', `${task.ref} keeps people signed in\n\nLong story`), commit('b', `${another.project.key}-${another.number} is not ours`)] };
    await github(c, 'push', push).expect(204);
    await github(c, 'push', push).expect(204);
    const { body } = await seun.get(`/integrations/tasks/${task.id}/code`).expect(200);
    expect(body).toMatchObject({ total: 1, items: [{ kind: 'COMMIT', title: `${task.ref} keeps people signed in`, author: 'Seun', repository: 'spotless/eat' }] });
    expect(await t.prisma.codeLink.count({ where: { taskId: another.id } })).toBe(0);

    const pull = (merged: boolean) => ({ repository, pull_request: { number: 7, title: 'Stay signed in', body: `Closes ${task.ref}`, html_url: 'https://github.com/spotless/eat/pull/7', state: merged ? 'closed' : 'open', merged, updated_at: '2027-01-05T09:00:00Z', user: { login: 'seun' }, head: { ref: 'x' } } });
    await github(c, 'pull_request', pull(false)).expect(204);
    await github(c, 'pull_request', pull(true)).expect(204);
    expect((await seun.get(`/integrations/tasks/${task.id}/code`)).body.items[0]).toMatchObject({ kind: 'CHANGE', ref: '7', state: 'merged' });
    // The task itself is as it was.
    expect((await seun.get(`/tasks/${task.id}`)).body.status.name).toBe(task.status.name);

    await chidi.post(`/integrations/repositories/${c.id}/secret`, { renew: true }).expect(200);
    await github(c, 'ping', { repository }).expect(401);
    await chidi.delete(`/integrations/repositories/${c.id}`).expect(204);
    expect((await seun.get(`/integrations/tasks/${task.id}/code`)).body.total).toBe(0);
  });

  it('works with GitLab, and takes a large message', async () => {
    const task = await newTask('Maps');
    const c = await connect('GITLAB');
    const body = { project: { path_with_namespace: 'spotless/eat' }, padding: 'x'.repeat(400_000), ref: 'refs/heads/maps', commits: [commit('c', `Fix ${task.ref}`)] };
    const send = (token: string) => t.http().post(c.address).set({ 'x-gitlab-event': 'Push Hook', 'x-gitlab-token': token }).send(body);
    await send('wrong').expect(401);
    await send(c.secret).expect(204);
    expect((await seun.get(`/integrations/tasks/${task.id}/code`)).body.total).toBe(1);
    await t.http().post('/api/v1/integrations/code/00000000-0000-4000-8000-000000000000').set('x-gitlab-token', c.secret).send({}).expect(401);
  });

  it('is set up by whoever manages the project, and seen by its people', async () => {
    const c = await connect('GITHUB');
    await seun.post('/integrations/repositories', { projectId: project.id, host: 'GITHUB' }).expect(403);
    await seun.post(`/integrations/repositories/${c.id}/secret`, { renew: false }).expect(403);
    await bola.get(`/integrations/repositories?projectId=${project.id}`).expect(404);
    await bola.post(`/integrations/repositories/${c.id}/secret`, { renew: false }).expect(404);
    expect((await admin.get('/integrations/repositories/all').expect(200)).body.items.map((r: any) => r.id)).toContain(c.id);
  });
});

describe('the calendar for other calendars', () => {
  it('shows a person their own events, until the address is changed', async () => {
    const start = new Date(Date.now() + 86_400_000);
    await seun.post('/events', { title: 'Dentist; private', start, end: new Date(start.getTime() + 3_600_000), frequency: 'WEEKLY' }).expect(201);
    const { body: { address } } = await seun.post('/integrations/calendar').expect(201);
    const read = (path: string) => t.http().get(path).buffer(true);
    const res = await read(address).expect(200);
    expect(res.headers['content-type']).toContain('text/calendar');
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.text.match(/SUMMARY:Dentist\\; private/g)!.length).toBeGreaterThan(20);
    const uids = [...res.text.matchAll(/^UID:.*$/gm)].map((m) => m[0]);
    expect(new Set(uids).size).toBe(uids.length);
    expect((await seun.get('/integrations/calendar')).body.lastUsedAt).not.toBeNull();
    expect((await admin.get('/integrations/calendar/count').expect(200)).body).toEqual({ people: 1, used: 1 });
    await seun.get('/integrations/calendar/count').expect(403);

    const { body: next } = await seun.post('/integrations/calendar').expect(201);
    await read(address).expect(404);
    await read(next.address).expect(200);
    await t.prisma.user.update({ where: { id: t.userId('seun') }, data: { status: 'SUSPENDED' } });
    await read(next.address).expect(404);
    await t.prisma.user.update({ where: { id: t.userId('seun') }, data: { status: 'ACTIVE' } });
    await seun.delete('/integrations/calendar').expect(204);
    await read(next.address).expect(404);
    expect(JSON.stringify(await t.prisma.auditLog.findMany({ where: { action: { startsWith: 'calendar_feed' } } }))).not.toContain(address.split('/').at(-1));
  });
});

it('keeps what happened for a month', async () => {
  const old = new Date(Date.now() - 31 * 86_400_000);
  await t.prisma.workEvent.createMany({ data: [{ kind: 'task.created', createdAt: old, handledAt: old }, { kind: 'task.created', createdAt: old }] });
  await events.tidy();
  expect(await t.prisma.workEvent.count({ where: { createdAt: old } })).toBe(1);
});
