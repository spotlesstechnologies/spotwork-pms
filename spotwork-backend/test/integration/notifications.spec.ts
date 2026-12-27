import { createECDH, randomBytes, randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ENV } from '../../src/config/env.js';
import { MailService } from '../../src/mail/mail.service.js';
import { DeliveryService } from '../../src/notifications/delivery.service.js';
import { PushService } from '../../src/notifications/push.service.js';
import { RemindersService } from '../../src/notifications/reminders.service.js';
import { createTestApp, devEmail, type TestApp } from '../support/app.js';

let t: TestApp;
type Caller = Awaited<ReturnType<TestApp['as']>>;
let people: Record<'chidi' | 'seun' | 'zainab' | 'kelechi' | 'amara' | 'adaeze' | 'tunde', Caller>;
let project: { id: string; key: string; statuses: { id: string; name: string }[] };

beforeAll(async () => {
  t = await createTestApp();
  const names = ['chidi', 'seun', 'zainab', 'kelechi', 'amara', 'adaeze', 'tunde'] as const;
  people = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await t.as(n, 'WORKSPACE')]))) as typeof people;
  const { chidi } = people;
  project = (await chidi.post('/projects', { name: 'Notices', key: 'NOTE', organisationId: org('spoteat'), departmentId: t.seed.departments.get('spoteat/Engineering') }).expect(201)).body;
  for (const n of ['seun', 'zainab']) await chidi.post(`/projects/${project.id}/members`, { userId: id(n), role: 'MEMBER' }).expect(200);
});
beforeEach(() => t.prisma.notification.deleteMany());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
afterAll(() => t.close());

const org = (slug: string) => t.seed.organisations.get(slug)!;
const id = (name: string) => t.userId(name);
const told = (name: string) => t.prisma.notification.findMany({ where: { userId: id(name) }, orderBy: { id: 'asc' } });
const titles = async (name: string) => (await told(name)).map((n) => n.title);
const task = async (rest: object = {}) => (await people.chidi.post(`/projects/${project.id}/tasks`, { title: 'Print the menus', ...rest }).expect(201)).body;
const status = (name: string) => project.statuses.find((s) => s.name === name)!.id;
const direct = async (by: Caller, ...names: string[]) => (await by.post('/chat/conversations', { userIds: names.map(id) }).expect(200)).body.id as string;
const send = (by: Caller, channelId: string, body: string, rest: object = {}) => by.post(`/chat/channels/${channelId}/messages`, { clientId: randomUUID(), body, ...rest }).expect(201);
const delivery = () => t.app.get(DeliveryService);
/** As if the waiting time were over. */
const hurry = () => t.prisma.$executeRaw`UPDATE "Notification" SET "emailAt" = "emailAt" - interval '2 hours', "pushAt" = "pushAt" - interval '2 hours'`;

describe('who is told', () => {
  it('tells whoever is given a task, once, and not whoever gave it', async () => {
    const { chidi, seun } = people;
    const made = await task({ assigneeIds: [id('seun'), id('chidi')] });
    const { body } = await seun.get('/notifications').expect(200);
    expect(body).toMatchObject({ total: 1, unread: 1, items: [{ topic: 'TASKS', title: `Chidi Okafor gave you ${made.ref}`, detail: 'Print the menus', link: `/tasks/${made.ref}`, read: false }] });
    expect(await titles('chidi')).toEqual([]);
    // Adding someone else does not tell those who already had it.
    await chidi.patch(`/tasks/${made.id}`, { assigneeIds: [id('seun'), id('zainab')] }).expect(200);
    expect(await titles('zainab')).toEqual([`Chidi Okafor gave you ${made.ref}`]);
    expect(await titles('seun')).toHaveLength(1);
  });

  it('tells followers of comments and moves, and a mention only once', async () => {
    const { seun, zainab } = people;
    const made = await task({ assigneeIds: [id('seun')] });
    await zainab.post(`/tasks/${made.id}/watch`).expect(200);
    await t.prisma.notification.deleteMany();
    await seun.post(`/tasks/${made.id}/comments`, { body: 'Secret words for @Zainab Yusuf', mentionIds: [id('zainab')] }).expect(201);
    await seun.post(`/tasks/${made.id}/move`, { statusId: status('In Progress') }).expect(200);
    expect(await titles('zainab')).toEqual([`Seun Alabi mentioned you on ${made.ref}`, `Seun Alabi moved ${made.ref} to In Progress`]);
    expect(await titles('chidi')).toEqual([`Seun Alabi commented on ${made.ref}`, `Seun Alabi moved ${made.ref} to In Progress`]);
    expect(await titles('seun')).toEqual([]);
    // What was written stays inside SpotWork.
    expect(JSON.stringify(await t.prisma.notification.findMany())).not.toContain('Secret');
  });

  it('stops telling someone who may no longer see the task', async () => {
    const made = await task();
    // The chief executive sees every project, without belonging to any.
    await people.adaeze.post(`/tasks/${made.id}/watch`).expect(200);
    const move = (name: string) => people.chidi.post(`/tasks/${made.id}/move`, { statusId: status(name) }).expect(200);
    await move('In Progress');
    expect(await titles('adaeze')).toHaveLength(1);
    const grants = await t.prisma.roleAssignment.findMany({ where: { userId: id('adaeze') } });
    await t.prisma.roleAssignment.deleteMany({ where: { userId: id('adaeze') } });
    await move('Blocked');
    expect(await titles('adaeze')).toHaveLength(1);
    await t.prisma.roleAssignment.createMany({ data: grants });
  });

  it('is undone with the change it belongs to', async () => {
    const made = await task({ assigneeIds: [id('seun')] });
    await t.prisma.notification.deleteMany();
    await people.chidi.patch(`/tasks/${made.id}`, { assigneeIds: [id('zainab'), id('bola')] }).expect(400);
    expect(await titles('zainab')).toEqual([]);
  });

  it('tells a manager about reports, and the author about the answer', async () => {
    const { seun } = people;
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date());
    const report = (await seun.post('/daily-reports', { date: day, summary: 'Done', plans: 'More' }).expect((r) => expect([200, 201]).toContain(r.status))).body;
    const { managerId } = await t.prisma.employeeProfile.findUniqueOrThrow({ where: { userId: id('seun') } });
    const manager = [...t.seed.users].find(([, u]) => u === managerId)![0];
    expect(await titles(manager)).toEqual(['Seun Alabi sent a daily report']);
    await (await t.as(manager, 'WORKSPACE')).post(`/daily-reports/${report.id}/review`, { decision: 'APPROVED', submittedAt: report.submittedAt, comment: 'Thanks' }).expect(200);
    expect((await told('seun'))[0]).toMatchObject({ topic: 'REPORTS', link: `/reports/${report.id}` });
    expect((await titles('seun'))[0]).toMatch(/approved your daily report$/);
  });
});

describe('chat', () => {
  it('says who wrote, never what, and is quiet for the muted and the reader', async () => {
    const { chidi, kelechi, zainab } = people;
    const channel = await direct(chidi, 'kelechi');
    await kelechi.post(`/chat/channels/${channel}/read`, { seq: 1000 }).expect(204);
    await send(chidi, channel, 'The code is 4417');
    const [row] = await told('kelechi');
    // Chat counts unread messages itself, so the list does not repeat them.
    expect(row).toMatchObject({ topic: 'MESSAGES', title: 'Chidi Okafor sent you a message', detail: '', inApp: false, emailAt: null });
    expect(row!.pushAt).not.toBeNull();
    await kelechi.post(`/chat/channels/${channel}/read`, { seq: 1000 }).expect(204);
    expect((await told('kelechi'))[0]!.readAt).not.toBeNull();

    const group = await direct(chidi, 'kelechi', 'zainab');
    await kelechi.patch(`/chat/channels/${group}/mine`, { muted: true }).expect(204);
    await t.prisma.notification.deleteMany();
    await send(chidi, group, 'Lunch?');
    await send(chidi, group, 'You too, @Kelechi Umeh', { mentionIds: [id('kelechi')] });
    expect(await titles('kelechi')).toEqual(['Chidi Okafor mentioned you in a conversation']);
    expect(await titles('zainab')).toHaveLength(2);
    await zainab.post(`/chat/channels/${group}/read`, { seq: 1000 }).expect(204);
  });

  it('waits until do not disturb is over', async () => {
    const { chidi, kelechi } = people;
    const channel = await direct(chidi, 'kelechi');
    await kelechi.patch('/chat/settings/mine', { quietMinutes: 60 }).expect(200);
    await send(chidi, channel, 'Are you there?');
    expect((await told('kelechi'))[0]!.pushAt!.getTime()).toBeGreaterThan(Date.now() + 50 * 60_000);
    await kelechi.patch('/chat/settings/mine', { quietMinutes: null }).expect(200);
  });
});

describe('choices', () => {
  it('follows what each person chose, and keeps warnings about their account', async () => {
    const { seun } = people;
    const choose = (body: object) => seun.patch('/notifications/choices', body);
    const { body } = await choose({ topic: 'TASKS', inApp: false, email: false, push: false }).expect(200);
    expect(body.items.find((c: any) => c.topic === 'TASKS')).toMatchObject({ inApp: false, email: false, push: false, locked: [] });
    await task({ assigneeIds: [id('seun')] });
    expect(await told('seun')).toEqual([]);
    await choose({ topic: 'TASKS', inApp: false, email: true, push: false }).expect(200);
    await task({ assigneeIds: [id('seun')] });
    expect((await seun.get('/notifications').expect(200)).body).toMatchObject({ total: 0, unread: 0 });
    expect(await told('seun')).toMatchObject([{ inApp: false, pushAt: null }]);
    const security = (await choose({ topic: 'SECURITY', inApp: false, email: false, push: false }).expect(200)).body.items.find((c: any) => c.topic === 'SECURITY');
    expect(security).toMatchObject({ inApp: true, email: true, push: false, locked: ['inApp', 'email'] });
    await choose({ topic: 'NONSENSE', inApp: true, email: true, push: true }).expect(400);
    await t.prisma.notificationChoice.deleteMany();
  });

  it('marks as read one, those about a page, or all, and only the caller’s own', async () => {
    const { seun, zainab } = people;
    const made = [await task({ assigneeIds: [id('seun')] }), await task({ assigneeIds: [id('seun')] }), await task({ assigneeIds: [id('seun')] })];
    const rows = await told('seun');
    await zainab.post('/notifications/read', { ids: [rows[0]!.id] }).expect(204);
    const unread = async () => (await seun.get('/notifications?unread=true').expect(200)).body.items.map((n: any) => n.link);
    expect(await unread()).toHaveLength(3);
    await seun.post('/notifications/read', { ids: [rows[0]!.id] }).expect(204);
    await seun.post('/notifications/read', { link: `/tasks/${made[1].ref}` }).expect(204);
    expect(await unread()).toEqual([`/tasks/${made[2].ref}`]);
    await seun.post('/notifications/read', {}).expect(204);
    expect(await unread()).toEqual([]);
  });
});

describe('email', () => {
  const outbox = () => vi.spyOn(t.app.get(MailService), 'send').mockResolvedValue(true);

  it('waits, gathers what is new into one, and leaves out what was read', async () => {
    const { seun, chidi } = people;
    const [a, b, c] = [await task({ assigneeIds: [id('seun')] }), await task({ assigneeIds: [id('seun')] }), await task({ assigneeIds: [id('seun')] })];
    const sent = outbox();
    await delivery().run();
    expect(sent.mock.calls).toEqual([]);
    await seun.post('/notifications/read', { link: `/tasks/${a.ref}` }).expect(204);
    // Only the first two are due. The third goes along, because it is about to be.
    await t.prisma.notification.updateMany({ where: { userId: id('seun'), link: { not: `/tasks/${c.ref}` } }, data: { emailAt: new Date(Date.now() - 1000) } });
    await delivery().run();
    expect(sent).toHaveBeenCalledTimes(1);
    const [mail] = sent.mock.calls[0]!;
    expect(mail).toMatchObject({ to: devEmail('seun'), subject: '2 new notifications in SpotWork' });
    expect(mail.text).toContain(`/tasks/${b.ref}`);
    expect(mail.text).toContain(`/tasks/${c.ref}`);
    expect(mail.text).not.toContain(`/tasks/${a.ref}\n`);
    await delivery().run();
    expect(sent).toHaveBeenCalledTimes(1);
    await chidi.get('/notifications').expect(200);
  });

  it('is sent once by two servers at work together', async () => {
    for (const n of ['seun', 'zainab', 'chidi', 'kelechi', 'amara']) {
      await t.prisma.notification.createMany({ data: Array.from({ length: 5 }, (_, i) => ({ userId: id(n), topic: 'TASKS' as const, title: `Thing ${i}`, detail: '', link: `/tasks/X-${i}`, inApp: true, emailAt: new Date(0) })) });
    }
    const sent = outbox();
    const other = new DeliveryService(t.app.get(ENV), t.prisma, t.app.get(MailService), t.app.get(PushService));
    await Promise.all([delivery().run(), other.run()]);
    expect(sent.mock.calls.map(([m]) => m.to).sort()).toEqual(['amara', 'chidi', 'kelechi', 'seun', 'zainab'].map(devEmail).sort());
  });

  it('tries again after a failure, and gives up in the end', async () => {
    await task({ assigneeIds: [id('seun')] });
    const sent = vi.spyOn(t.app.get(MailService), 'send').mockResolvedValue(false);
    for (let i = 1; i <= 7; i++) {
      await hurry();
      await delivery().run();
      expect(sent).toHaveBeenCalledTimes(Math.min(i, 5));
    }
    expect((await told('seun'))[0]!.emailAt).toBeNull();
  });

  it('sends a warning about an account on its own, and nothing to someone who has left', async () => {
    const sent = outbox();
    await task({ assigneeIds: [id('seun'), id('zainab')] });
    await t.prisma.notification.create({ data: { userId: id('seun'), topic: 'SECURITY', title: 'Your password\r\nBcc: x@example.com', detail: '', link: '/settings', inApp: true, emailAt: new Date(0) } });
    await t.prisma.user.update({ where: { id: id('zainab') }, data: { status: 'SUSPENDED' } });
    await hurry();
    await delivery().run();
    await t.prisma.user.update({ where: { id: id('zainab') }, data: { status: 'ACTIVE' } });
    expect(sent.mock.calls.map(([m]) => m.to)).toEqual([devEmail('seun'), devEmail('seun')]);
    expect(sent.mock.calls[0]![0].subject).toBe('Your password Bcc: x@example.com');
  });
});

describe('browser notifications', () => {
  const ece = createRequire(import.meta.url)('http_ece') as { decrypt(body: Buffer, options: object): Buffer };
  let server: Server;
  let answer = 201;
  let received: { headers: Record<string, unknown>; body: Buffer }[] = [];
  const secret = createECDH('prime256v1');
  const p256dh = secret.generateKeys().toString('base64url');
  const auth = randomBytes(16);
  let endpoint = '';

  beforeAll(async () => {
    // Stands in for the push service of a browser.
    server = createServer((req, res) => {
      const parts: Buffer[] = [];
      req.on('data', (d: Buffer) => parts.push(d));
      req.on('end', () => {
        received.push({ headers: req.headers, body: Buffer.concat(parts) });
        res.writeHead(answer).end();
      });
    }).listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}/seun`;
  });
  beforeEach(() => {
    received = [];
    answer = 201;
  });
  afterAll(() => server.close());

  const add = (by: Caller, address = endpoint) => by.post('/notifications/devices', { endpoint: address, p256dh, auth: auth.toString('base64url') });

  it('encrypts what it sends, so that only the browser can read it', async () => {
    const { seun } = people;
    expect((await seun.get('/notifications/choices').expect(200)).body.pushKey).toMatch(/^[\w-]{80,}$/);
    await add(seun).expect(204);
    const made = await task({ assigneeIds: [id('seun')] });
    await hurry();
    await delivery().run();
    expect(received).toHaveLength(1);
    const [{ headers, body }] = received as [(typeof received)[0]];
    expect(headers.authorization).toMatch(/^(vapid|WebPush) /);
    expect(body.includes('Print')).toBe(false);
    const text = ece.decrypt(body, { version: 'aes128gcm', privateKey: secret, authSecret: auth.toString('base64url') }).toString();
    expect(JSON.parse(text)).toEqual({ title: `Chidi Okafor gave you ${made.ref}`, body: 'Print the menus', link: `/tasks/${made.ref}` });
    await delivery().run();
    expect(received).toHaveLength(1);
  });

  it('gathers several into one, and forgets a browser that has gone', async () => {
    await task({ assigneeIds: [id('seun')] });
    await task({ assigneeIds: [id('seun')] });
    answer = 410;
    await hurry();
    await delivery().run();
    expect(received).toHaveLength(1);
    expect(await t.prisma.pushDevice.count({ where: { userId: id('seun') } })).toBe(0);
  });

  it('ends with the sign-in it belongs to', async () => {
    const leaving = await t.as('seun', 'WORKSPACE');
    await add(leaving).expect(204);
    const { sessionId } = await t.prisma.pushDevice.findFirstOrThrow({ where: { userId: id('seun') } });
    await t.prisma.session.update({ where: { id: sessionId }, data: { revokedAt: new Date() } });
    await task({ assigneeIds: [id('seun')] });
    await hurry();
    await delivery().run();
    expect(received).toEqual([]);
    await delivery().tidy();
    expect(await t.prisma.pushDevice.count({ where: { userId: id('seun') } })).toBe(0);
  });

  it('belongs to whoever used the browser last, and calls no other address', async () => {
    const { seun, zainab } = people;
    await add(seun).expect(204);
    await add(zainab).expect(204);
    expect(await t.prisma.pushDevice.findMany({ select: { userId: true } })).toEqual([{ userId: id('zainab') }]);
    await seun.post('/notifications/devices/remove', { endpoint }).expect(204);
    expect(await t.prisma.pushDevice.count()).toBe(1);
    await zainab.post('/notifications/devices/remove', { endpoint }).expect(204);
    expect(await t.prisma.pushDevice.count()).toBe(0);
    for (const address of ['https://example.com/x', 'http://169.254.169.254/latest', 'https://fcm.googleapis.com.evil.example/x', 'https://fcm.googleapis.com:444/x', 'http://fcm.googleapis.com/x', 'https://a@fcm.googleapis.com/x']) {
      expect((await add(seun, address).expect(400)).body.code, address).toMatch(/UNKNOWN_PUSH_SERVICE|VALIDATION_FAILED/);
    }
    await add(seun, 'https://fcm.googleapis.com/fcm/send/abc').expect(204);
    await t.prisma.pushDevice.deleteMany();
  });
});

describe('reminders', () => {
  const at = (iso: string) => vi.useFakeTimers({ toFake: ['Date'], now: new Date(iso) });
  const reminders = () => t.app.get(RemindersService).run();
  const only = async (name: string, topic: string) => (await told(name)).filter((n) => n.topic === topic).map((n) => n.title);

  it('come the day before, after the day, and to the owner three days later, once each', async () => {
    const made = await task({ assigneeIds: [id('seun')], dueDate: '2030-03-14' });
    const about = async (name: string) => (await only(name, 'DEADLINES')).filter((x) => x.startsWith(made.ref));
    await t.prisma.notification.deleteMany();
    at('2030-03-13T06:00:00Z'); // 7 in the morning in Lagos.
    await reminders();
    expect(await about('seun')).toEqual([]);
    at('2030-03-13T08:00:00Z');
    await reminders();
    await reminders();
    expect(await about('seun')).toEqual([`${made.ref} is due tomorrow`]);
    at('2030-03-14T10:00:00Z');
    await reminders();
    expect(await about('seun')).toHaveLength(1);
    at('2030-03-15T10:00:00Z');
    await reminders();
    expect(await about('seun')).toEqual([`${made.ref} is due tomorrow`, `${made.ref} was due on Thursday 14 March`]);
    expect(await about('chidi')).toEqual([]);
    at('2030-03-17T10:00:00Z');
    await reminders();
    await reminders();
    expect(await about('seun')).toHaveLength(2);
    expect(await about('chidi')).toEqual([`${made.ref} in your project has been late since Thursday 14 March`]);
  });

  it('skip finished work, and projects that are on hold', async () => {
    const done = await task({ assigneeIds: [id('zainab')], dueDate: '2030-04-10' });
    await people.chidi.post(`/tasks/${done.id}/move`, { statusId: status('In Progress') }).expect(200);
    await people.chidi.post(`/tasks/${done.id}/move`, { statusId: status('Completed') }).expect(200);
    await task({ assigneeIds: [id('seun')], dueDate: '2030-04-10' });
    await people.chidi.patch(`/projects/${project.id}`, { status: 'ON_HOLD' }).expect(200);
    at('2030-04-09T10:00:00Z');
    await reminders();
    vi.useRealTimers();
    await people.chidi.patch(`/projects/${project.id}`, { status: 'ACTIVE' }).expect(200);
    expect([...(await only('seun', 'DEADLINES')), ...(await only('zainab', 'DEADLINES'))]).toEqual([]);
  });

  it('ask for the daily report on working days, and tell the manager next morning', async () => {
    at('2030-03-15T15:00:00Z'); // Friday, 4 in the afternoon in Lagos.
    await reminders();
    expect((await only('seun', 'REPORTS')).filter((x) => x === 'Your daily report is due')).toEqual([]);
    at('2030-03-15T15:40:00Z');
    await reminders();
    await reminders();
    expect((await only('seun', 'REPORTS')).filter((x) => x === 'Your daily report is due')).toHaveLength(1);
    await t.prisma.notification.deleteMany();
    at('2030-03-16T17:00:00Z'); // Saturday.
    await reminders();
    expect(await only('seun', 'REPORTS')).toEqual([]);
    at('2030-03-18T09:00:00Z');
    await reminders();
    await reminders();
    const { managerId } = await t.prisma.employeeProfile.findUniqueOrThrow({ where: { userId: id('seun') } });
    const rows = await t.prisma.notification.findMany({ where: { userId: managerId!, topic: 'REPORTS', title: { contains: 'missing' } } });
    expect(rows.map((r) => r.title)).toEqual([expect.stringMatching(/missing for Friday 15 March$/)]);
  });
});

describe('account security', () => {
  const AGENTS = { office: 'Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 Safari/537.36', later: 'Mozilla/5.0 (Windows NT 10.0) Chrome/141.0 Safari/537.36', phone: 'Mozilla/5.0 (Linux; Android 15) Chrome/140.0 Mobile Safari/537.36' };

  it('warns of a sign-in from a new device, but not of the first or of an update', async () => {
    await t.prisma.session.deleteMany({ where: { userId: id('amara') } });
    const signIn = (agent: string) =>
      t.http().post('/api/v1/auth/login').set('Origin', 'http://localhost:3000').set('User-Agent', agent).send({ email: devEmail('amara'), password: 'violet-harbour-lantern-42', client: 'WORKSPACE' }).expect(200);
    await signIn(AGENTS.office);
    await signIn(AGENTS.later);
    expect(await told('amara')).toEqual([]);
    await signIn(AGENTS.phone);
    expect(await told('amara')).toMatchObject([{ topic: 'SECURITY', title: 'New sign-in with Chrome on Android', inApp: true }]);
  });

  it('tells someone their password or roles changed', async () => {
    const amara = await t.as('amara', 'WORKSPACE');
    await amara.post('/auth/password/change', { currentPassword: 'violet-harbour-lantern-42', newPassword: 'quiet-meadow-bicycle-77' }).expect(204);
    expect(await titles('amara')).toEqual(['Your password was changed']);
    const { tunde } = people;
    await tunde.post(`/employees/${id('kelechi')}/roles`, { roleId: await t.roleId('project_manager'), organisationId: org('spoteat'), includeDescendants: false }).expect((r) => expect([200, 201, 204], JSON.stringify(r.body)).toContain(r.status));
    const row = await t.prisma.roleAssignment.findFirstOrThrow({ where: { userId: id('kelechi'), role: { key: 'project_manager' } } });
    await tunde.delete(`/employees/${id('kelechi')}/roles/${row.id}`).expect(200);
    expect(await titles('kelechi')).toEqual([expect.stringMatching(/ gave you the role Project Manager$/i), expect.stringMatching(/ removed your role Project Manager$/i)]);
  });
});
