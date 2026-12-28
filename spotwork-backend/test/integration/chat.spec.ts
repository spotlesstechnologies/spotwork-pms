import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { SessionService } from '../../src/identity/session.service.js';
import type { LiveEvent } from '../../src/live/live.dto.js';
import { createTestApp, type TestApp } from '../support/app.js';

let t: TestApp;
type Caller = Awaited<ReturnType<TestApp['as']>>;
let people: Record<'chidi' | 'amara' | 'seun' | 'zainab' | 'kelechi' | 'bola' | 'grace' | 'adaeze' | 'tunde' | 'halima', Caller>;
const sockets: Socket[] = [];

beforeAll(async () => {
  t = await createTestApp();
  const names = ['chidi', 'amara', 'seun', 'zainab', 'kelechi', 'bola', 'grace', 'adaeze', 'tunde', 'halima'] as const;
  people = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await t.as(n, 'WORKSPACE')]))) as typeof people;
});
afterEach(() => sockets.splice(0).forEach((s) => s.disconnect()));
afterAll(() => t.close());

const org = (slug: string) => t.seed.organisations.get(slug)!;
const id = (name: string) => t.userId(name);
const send = (by: Caller, channelId: string, body: string, rest: object = {}) =>
  by.post(`/chat/channels/${channelId}/messages`, { clientId: randomUUID(), body, ...rest });
/** Made by an administrator, who brings people in, hands it to its manager and leaves. */
const make = async (manager: Caller, name: string, { people: others = [], ...rest }: { people?: string[]; [key: string]: unknown } = {}) => {
  const { tunde } = people;
  const c = (await tunde.post('/chat/channels', { name, isPrivate: false, organisationId: org('spoteat'), ...rest }).expect(201)).body;
  const managerId = Object.entries(people).find(([, p]) => p === manager)![0];
  await tunde.post(`/chat/channels/${c.id}/members`, { userId: id(managerId), role: 'MANAGER' }).expect(200);
  for (const n of others) await tunde.post(`/chat/channels/${c.id}/members`, { userId: id(n) }).expect(200);
  await tunde.delete(`/chat/channels/${c.id}/members/${id('tunde')}`).expect(204);
  return (await manager.get(`/chat/channels/${c.id}`).expect(200)).body;
};
const direct = async (by: Caller, ...names: string[]) => (await by.post('/chat/conversations', { userIds: names.map(id) }).expect(200)).body;
const inList = async (by: Caller, channelId: string) => (await by.get('/chat/channels').expect(200)).body.items.find((c: any) => c.id === channelId);

/** A browser: remembers what it was told, and waits for the next event that fits. */
async function browser(name: string) {
  const session = await t.app.get(SessionService).create(t.prisma, id(name), 'WORKSPACE');
  const { port } = t.app.getHttpServer().address() as AddressInfo;
  const socket = io(`http://127.0.0.1:${port}`, { path: '/api/v1/live', transports: ['websocket'], auth: { token: session.accessToken }, reconnection: false, forceNew: true });
  sockets.push(socket);
  const heard: LiveEvent[] = [];
  socket.on('event', (e: LiveEvent) => heard.push(e));
  await new Promise<void>((resolve, reject) => {
    socket.on('connect', () => resolve());
    socket.on('connect_error', reject);
  });
  const until = async (check: () => boolean) => {
    for (let i = 0; i < 100; i++) {
      if (check()) return;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error(`Never happened. Heard: ${JSON.stringify(heard)}`);
  };
  return {
    socket,
    heard,
    sessionId: session.refreshToken.split('.')[0]!,
    hears: (type: LiveEvent['type'], channelId: string) => until(() => heard.some((e) => e.type === type && 'channelId' in e && e.channelId === channelId)),
    closes: () => until(() => socket.disconnected),
  };
}

describe('who makes channels and adds people', () => {
  it('is only administrators, whatever else someone manages', async () => {
    const { chidi, amara, seun, bola, kelechi, tunde, adaeze } = people;
    const body = { name: 'Ours', isPrivate: true, organisationId: org('spoteat') };
    // A department head, a team lead, a developer, a project manager and an employee.
    for (const [i, by] of [chidi, amara, seun, bola, kelechi].entries()) {
      await by.post('/chat/channels', { ...body, organisationId: org(by === bola ? 'spotride' : 'spoteat'), name: `Ours ${i}` }).expect(403);
    }
    expect(await t.prisma.channel.count({ where: { name: { startsWith: 'Ours' } } })).toBe(0);

    // One that covers the whole group, where the CEO works too.
    const c = (await tunde.post('/chat/channels', { ...body, organisationId: org('spotless'), wide: true }).expect(201)).body;
    expect(c).toMatchObject({ canAdd: true, canManage: true });
    await tunde.post(`/chat/channels/${c.id}/members`, { userId: id('chidi'), role: 'MANAGER' }).expect(200);
    await tunde.post(`/chat/channels/${c.id}/members`, { userId: id('seun') }).expect(200);
    // Running a channel is not enough to bring people in, though it lets someone choose who runs it with them.
    expect((await chidi.get(`/chat/channels/${c.id}`)).body).toMatchObject({ canAdd: false, canManage: true });
    for (const by of [chidi, seun]) await by.post(`/chat/channels/${c.id}/members`, { userId: id('zainab') }).expect(403);
    await chidi.post(`/chat/channels/${c.id}/members`, { userId: id('zainab'), role: 'MANAGER' }).expect(403);
    expect(await t.prisma.channelMember.count({ where: { channelId: c.id } })).toBe(3);
    await chidi.post(`/chat/channels/${c.id}/members`, { userId: id('seun'), role: 'MANAGER' }).expect(200);
    // An administrator who belongs to it adds people without running it. One who does not is kept out.
    await adaeze.post(`/chat/channels/${c.id}/members`, { userId: id('adaeze') }).expect(404);
    await tunde.post(`/chat/channels/${c.id}/members`, { userId: id('adaeze') }).expect(200);
    expect((await adaeze.get(`/chat/channels/${c.id}`)).body).toMatchObject({ canAdd: true, canManage: false });
    await adaeze.post(`/chat/channels/${c.id}/members`, { userId: id('zainab') }).expect(200);
    await adaeze.post(`/chat/channels/${c.id}/members`, { userId: id('amara'), role: 'MANAGER' }).expect(403);
    await tunde.patch(`/chat/channels/${c.id}`, { archived: true }).expect(200);
    expect((await tunde.get(`/chat/channels/${c.id}`)).body.canAdd).toBe(false);
  });
});

describe('who can see a channel', () => {
  it('opens public channels to staff of the place, and to nobody else', async () => {
    const { chidi, kelechi, bola, grace, tunde } = people;
    const c = await make(chidi, 'Lunch plans', { topic: 'Where to eat', people: ['seun'] });
    expect((await kelechi.get('/chat/channels/open?search=lunch').expect(200)).body.items).toMatchObject([{ id: c.id, peopleCount: 2 }]);
    await kelechi.get(`/chat/channels/${c.id}`).expect(200);
    // Another company, and a contractor whose role covers one team.
    for (const outsider of [bola, grace]) {
      await outsider.get(`/chat/channels/${c.id}`).expect(404);
      await outsider.get(`/chat/channels/${c.id}/messages`).expect(404);
      await outsider.post(`/chat/channels/${c.id}/join`).expect(404);
      expect((await outsider.get('/chat/channels/open').expect(200)).body.items.map((x: any) => x.id)).not.toContain(c.id);
    }
    expect((await send(kelechi, c.id, 'Rice?').expect(403)).body.code).toBe('NOT_JOINED');
    await kelechi.post(`/chat/channels/${c.id}/join`).expect(200);
    await send(kelechi, c.id, 'Rice?').expect(201);
    // A contractor can be brought in by name; someone from elsewhere cannot.
    const other = (await tunde.post('/chat/channels', { name: 'Dinner plans', isPrivate: false, organisationId: org('spoteat') }).expect(201)).body;
    await tunde.post(`/chat/channels/${other.id}/members`, { userId: id('grace') }).expect(200);
    await send(grace, other.id, 'Yes please').expect(201);
    expect((await tunde.post(`/chat/channels/${other.id}/members`, { userId: id('bola') }).expect(400)).body.code).toBe('NOT_COVERED');
    expect((await tunde.post('/chat/channels', { name: 'lunch PLANS', isPrivate: false, organisationId: org('spoteat') }).expect(409)).body.code).toBe('ALREADY_EXISTS');
  });

  it('keeps a department channel to the department', async () => {
    const { chidi, seun, kelechi, tunde } = people;
    const c = await make(chidi, 'Engineering', { departmentId: t.seed.departments.get('spoteat/Engineering') });
    await seun.get(`/chat/channels/${c.id}`).expect(200);
    await kelechi.get(`/chat/channels/${c.id}`).expect(404);
    // A department of another company.
    await tunde.post('/chat/channels', { name: 'Not there', isPrivate: false, organisationId: org('spotride'), departmentId: t.seed.departments.get('spoteat/Engineering') }).expect(400);
  });

  it('hides private channels and direct messages from everyone else, whatever their role', async () => {
    const { chidi, seun, adaeze, tunde, halima } = people;
    const secret = await make(chidi, 'Pay review', { isPrivate: true, people: ['seun'] });
    const talk = await direct(chidi, 'seun');
    await send(chidi, secret.id, 'zebra figures').expect(201);
    const { body: dm } = await send(chidi, talk.id, 'zebra in private').expect(201);
    for (const boss of [adaeze, tunde, halima]) {
      for (const c of [secret, talk]) {
        await boss.get(`/chat/channels/${c.id}`).expect(404);
        await boss.get(`/chat/channels/${c.id}/messages`).expect(404);
        await boss.patch(`/chat/channels/${c.id}`, { name: 'Mine now' }).expect(404);
        await boss.post(`/chat/channels/${c.id}/members`, { userId: id('tunde') }).expect(404);
        await send(boss, c.id, 'hello').expect(404);
      }
      await boss.get(`/chat/channels/${talk.id}/messages/${dm.id}`).expect(404);
      expect((await boss.get('/chat/messages?search=zebra').expect(200)).body.total).toBe(0);
      await boss.delete(`/chat/channels/${talk.id}/messages/${dm.id}`).expect(404);
    }
    expect((await seun.get('/chat/messages?search=zebra').expect(200)).body.total).toBe(2);
    // Nor can it be forwarded out by someone who never saw it.
    const other = await direct(tunde, 'halima');
    expect((await send(tunde, other.id, 'look', { forwardId: dm.id }).expect(400)).body.code).toBe('INVALID_FORWARD');
    // The audit log says that a channel was made, never what was said.
    const log = JSON.stringify(await t.prisma.auditLog.findMany());
    expect(log).toContain('channel.created');
    expect(log).not.toContain('zebra');
  });

  it('follows the people of a project', async () => {
    const { bola, seun, adaeze, tunde } = people;
    const project = (await bola.post('/projects', { name: 'Night shift', key: 'NIGHT', organisationId: org('spotride') }).expect(201)).body;
    await seun.post('/chat/channels', { name: 'Night shift', isPrivate: true, projectId: project.id }).expect(404);
    // Its own manager asks an administrator.
    await bola.post('/chat/channels', { name: 'Night shift', isPrivate: true, projectId: project.id }).expect(403);
    const c = (await tunde.post('/chat/channels', { name: 'Night shift', isPrivate: true, projectId: project.id }).expect(201)).body;
    const emeka = await t.as('emeka', 'WORKSPACE');
    await emeka.get(`/chat/channels/${c.id}`).expect(404);
    await bola.post(`/projects/${project.id}/members`, { userId: id('emeka'), role: 'MEMBER' }).expect((r) => expect([200, 201]).toContain(r.status));
    await emeka.get(`/chat/channels/${c.id}`).expect(200);
    expect((await emeka.get(`/projects/${project.id}`)).body.channelId).toBe(c.id);
    expect((await bola.delete(`/chat/channels/${c.id}/members/${id('emeka')}`).expect(409)).body.code).toBe('PROJECT_CHANNEL');
    // Seeing every project does not open their conversations.
    expect((await adaeze.get(`/projects/${project.id}`).expect(200)).body.channelId).toBeNull();
    await adaeze.get(`/chat/channels/${c.id}`).expect(404);
    await bola.delete(`/projects/${project.id}/members/${id('emeka')}`).expect(204);
    await emeka.get(`/chat/channels/${c.id}`).expect(404);
    expect((await tunde.post('/chat/channels', { name: 'Again', isPrivate: true, projectId: project.id }).expect(409)).body.code).toBe('ALREADY_EXISTS');
  });

  it('puts everyone in announcements, where only managers write', async () => {
    const { kelechi, adaeze, halima } = people;
    const body = { name: 'Company news', isPrivate: false, organisationId: org('spotless'), wide: true, announceOnly: true };
    await kelechi.post('/chat/channels', { ...body, organisationId: org('spoteat'), wide: false }).expect(403);
    const c = (await adaeze.post('/chat/channels', body).expect(201)).body;
    expect((await inList(kelechi, c.id)).name).toBe('Company news');
    await send(adaeze, c.id, 'Welcome').expect(201);
    expect((await inList(kelechi, c.id)).unread).toBe(1);
    expect((await send(kelechi, c.id, 'Thanks').expect(403)).body.code).toBe('ANNOUNCEMENTS_ONLY');
    expect((await kelechi.delete(`/chat/channels/${c.id}/members/${id('kelechi')}`).expect(409)).body.code).toBe('EVERYONE_STAYS');
    // Someone new is told from now on, without a pile of old news.
    const invited = (await halima.post('/employees', {
      email: 'new.person@spotwork.example', firstName: 'New', lastName: 'Person', jobTitle: 'Cook', employmentType: 'FULL_TIME', workMode: 'ONSITE',
      organisationId: org('spoteat'), roleId: await t.roleId('employee'),
    }).expect(201)).body.employee;
    const member = await t.prisma.channelMember.findUniqueOrThrow({ where: { channelId_userId: { channelId: c.id, userId: invited.id } } });
    expect(member.readSeq).toBe(1);
    // It reaches every company, but does not show anyone who works in the others.
    const seen = (await kelechi.get(`/chat/channels/${c.id}`).expect(200)).body;
    expect(seen.peopleCount).toBeGreaterThan(seen.people.length);
    expect(seen.people.map((p: any) => p.firstName)).toEqual(expect.arrayContaining(['Adaeze', 'Chidi']));
    expect(seen.people.map((p: any) => p.firstName)).not.toContain('Emeka');
  });

  it('takes people out of the channels of a place they leave', async () => {
    const { seun, halima } = people;
    const c = await make(seun, 'Uptime', { isPrivate: true, organisationId: org('spotcloud'), people: ['musa'] });
    await seun.post(`/chat/channels/${c.id}/members`, { userId: id('musa'), role: 'MANAGER' }).expect(200);
    const { memberships } = (await halima.get(`/employees/${id('seun')}`).expect(200)).body;
    const extra = memberships.find((m: any) => m.organisation.id === org('spotcloud'));
    await halima.delete(`/employees/${id('seun')}/memberships/${extra.id}`).expect(200);
    await seun.get(`/chat/channels/${c.id}`).expect(404);
  });
});

describe('conversations', () => {
  it('always returns the same people to the same conversation', async () => {
    const { chidi, amara, kelechi } = people;
    const [a, b] = await Promise.all([direct(chidi, 'amara'), direct(amara, 'chidi')]);
    expect(a.id).toBe(b.id);
    expect(a).toMatchObject({ kind: 'DIRECT', name: 'Amara Nwosu' });
    // Nobody is shown a conversation in which nothing was said.
    const quiet = await direct(kelechi, 'zainab');
    expect(await inList(people.zainab, quiet.id)).toBeUndefined();
    const group = await direct(chidi, 'amara', 'kelechi');
    expect(group.kind).toBe('GROUP');
    expect(group.id).not.toBe(a.id);
    expect((await chidi.post(`/chat/channels/${group.id}/members`, { userId: id('seun') }).expect(409)).body.code).toBe('FIXED_PEOPLE');
    // Kelechi cannot see who works at SpotRide.
    expect((await kelechi.post('/chat/conversations', { userIds: [id('emeka')] }).expect(400)).body.code).toBe('PERSON_UNAVAILABLE');
    await chidi.post('/chat/conversations', { userIds: [id('chidi')] }).expect(400);
  });

  it('counts what is unread, and shows who has read it only between chosen people', async () => {
    const { chidi, zainab } = people;
    const talk = await direct(chidi, 'zainab');
    await send(chidi, talk.id, 'One').expect(201);
    await send(chidi, talk.id, 'Two, @Zainab Yusuf', { mentionIds: [id('zainab'), id('bola')] }).expect(201);
    expect(await inList(zainab, talk.id)).toMatchObject({ unread: 2, mentions: 1 });
    expect(await inList(chidi, talk.id)).toMatchObject({ unread: 0 });
    await zainab.post(`/chat/channels/${talk.id}/read`, { seq: 99 }).expect(204);
    await zainab.post(`/chat/channels/${talk.id}/read`, { seq: 1 }).expect(204);
    expect(await inList(zainab, talk.id)).toMatchObject({ unread: 0, mentions: 0 });
    const seen = (await chidi.get(`/chat/channels/${talk.id}`).expect(200)).body;
    expect(seen.people.find((p: any) => p.id === id('zainab')).readSeq).toBe(2);
    const c = await make(chidi, 'No receipts');
    expect((await chidi.get(`/chat/channels/${c.id}`)).body.people[0].readSeq).toBeNull();
  });
});

describe('messages', () => {
  it('adds a message once however often it is sent, numbered without gaps', async () => {
    const { chidi, seun, amara } = people;
    const c = await make(chidi, 'Busy channel');
    for (const p of [seun, amara]) await p.post(`/chat/channels/${c.id}/join`).expect(200);
    const again = { clientId: randomUUID(), body: 'Only once' };
    const copies = await Promise.all([1, 2, 3].map(() => chidi.post(`/chat/channels/${c.id}/messages`, again).expect(201)));
    expect(new Set(copies.map((r) => r.body.id)).size).toBe(1);
    expect((await seun.post(`/chat/channels/${c.id}/messages`, again)).status).toBe(409);
    await Promise.all(Array.from({ length: 24 }, (_, i) => send([chidi, seun, amara][i % 3]!, c.id, `Line ${i}`).expect(201)));
    const all = (await seun.get(`/chat/channels/${c.id}/messages?after=0&limit=100`).expect(200)).body;
    expect(all.items.map((m: any) => m.seq)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
    // Paging back from the end, then catching up from the middle, misses nothing.
    const page = (await seun.get(`/chat/channels/${c.id}/messages?limit=10`)).body;
    expect(page).toMatchObject({ more: true });
    const older = (await seun.get(`/chat/channels/${c.id}/messages?limit=100&before=${page.items[0].seq}`)).body;
    expect([...older.items, ...page.items].map((m: any) => m.id)).toEqual(all.items.map((m: any) => m.id));
  });

  it('threads, edits, reactions, pins, saves and forwards', async () => {
    const { chidi, seun } = people;
    const c = await make(chidi, 'Everything');
    await seun.post(`/chat/channels/${c.id}/join`).expect(200);
    const first = (await send(chidi, c.id, 'What do we ship?').expect(201)).body;
    const at = `/chat/channels/${c.id}/messages/${first.id}`;
    const reply = (await send(seun, c.id, 'The checkout, @Chidi Okafor', { threadId: first.id, mentionIds: [id('chidi')] }).expect(201)).body;
    expect((await send(chidi, c.id, 'Deeper', { threadId: reply.id }).expect(400)).body.code).toBe('INVALID_THREAD');
    expect((await chidi.get(at)).body).toMatchObject({ replyCount: 1 });
    expect((await chidi.get(`/chat/channels/${c.id}/messages`)).body.items).toHaveLength(1);
    expect((await chidi.get(`/chat/channels/${c.id}/messages?threadId=${first.id}`)).body.items).toMatchObject([{ id: reply.id }]);
    // A reply that names someone is not lost inside its thread.
    expect(await inList(chidi, c.id)).toMatchObject({ unread: 1, mentions: 1 });

    await seun.patch(at, { body: 'Changed by another' }).expect(403);
    expect((await chidi.patch(at, { body: 'What do we ship on Friday?' }).expect(200)).body.editedAt).toBeTruthy();
    await seun.post(`${at}/reactions`, { emoji: '👍🏾', on: true }).expect(200);
    await seun.post(`${at}/reactions`, { emoji: '👍🏾', on: true }).expect(200);
    await seun.post(`${at}/reactions`, { emoji: '<b>', on: true }).expect(400);
    expect((await chidi.post(`${at}/pin`, { on: true }).expect(200)).body).toMatchObject({
      pinned: true, reactions: [{ emoji: '👍🏾', people: ['Seun Alabi'], mine: false }],
    });
    await seun.post(`${at}/save`, { on: true }).expect(200);
    expect((await seun.get('/chat/messages?saved=true')).body.items).toMatchObject([{ message: { id: first.id }, channelName: 'Everything' }]);
    expect((await chidi.get('/chat/messages?saved=true')).body.total).toBe(0);
    const talk = await direct(seun, 'amara');
    expect((await send(seun, talk.id, 'See this', { forwardId: first.id }).expect(201)).body.forwarded).toEqual({ authorName: 'Chidi Okafor', body: 'What do we ship on Friday?' });
    await send(seun, talk.id, '', { forwardId: first.id }).expect(201);
    await send(seun, talk.id, '  ').expect(400);

    await seun.delete(at).expect(403);
    await chidi.delete(`/chat/channels/${c.id}/messages/${reply.id}`).expect(204);
    await chidi.delete(at).expect(204);
    const gone = (await seun.get(at).expect(200)).body;
    expect(gone).toMatchObject({ deleted: true, body: '', pinned: false, saved: false, reactions: [], canEdit: false });
    expect((await t.prisma.message.findUniqueOrThrow({ where: { id: first.id } })).body).toBe('');
    expect((await seun.get('/chat/messages?search=ship on friday')).body.total).toBe(0);
  });

  it('stops writing in an archived channel, and keeps a manager in charge', async () => {
    const { chidi, seun } = people;
    const c = await make(chidi, 'Old topic');
    await seun.post(`/chat/channels/${c.id}/join`).expect(200);
    await seun.patch(`/chat/channels/${c.id}`, { topic: 'Mine' }).expect(403);
    expect((await chidi.delete(`/chat/channels/${c.id}/members/${id('chidi')}`).expect(409)).body.code).toBe('LAST_MANAGER');
    await chidi.patch(`/chat/channels/${c.id}`, { archived: true }).expect(200);
    expect((await send(seun, c.id, 'Anyone?').expect(409)).body.code).toBe('CHANNEL_ARCHIVED');
    const second = await make(chidi, 'Old topic');
    expect((await chidi.patch(`/chat/channels/${c.id}`, { archived: false }).expect(409)).body.code).toBe('ALREADY_EXISTS');
    await chidi.patch(`/chat/channels/${second.id}`, { name: 'New topic' }).expect(200);
    await chidi.patch(`/chat/channels/${c.id}`, { archived: false }).expect(200);
    await send(seun, c.id, 'Back again').expect(201);
  });
});

describe('live updates', () => {
  it('needs a live session', async () => {
    const { port } = t.app.getHttpServer().address() as AddressInfo;
    for (const token of ['', 'nonsense', undefined]) {
      const socket = io(`http://127.0.0.1:${port}`, { path: '/api/v1/live', transports: ['websocket'], auth: { token }, reconnection: false, forceNew: true });
      sockets.push(socket);
      const error = await new Promise<Error>((resolve, reject) => {
        socket.on('connect_error', resolve);
        socket.on('connect', () => reject(new Error('Connected')));
      });
      expect(error.message).toBe('UNAUTHENTICATED');
    }
  });

  it('tells those in a channel, with ids only, and stops the moment someone is removed', async () => {
    const { chidi } = people;
    const c = await make(chidi, 'Live private', { isPrivate: true, people: ['zainab'] });
    const [zainab, kelechi, own] = await Promise.all([browser('zainab'), browser('kelechi'), browser('chidi')]);
    await send(chidi, c.id, 'giraffe').expect(201);
    await Promise.all([zainab.hears('message', c.id), own.hears('message', c.id)]);
    expect(JSON.stringify(zainab.heard)).not.toContain('giraffe');
    // The first is told as it happens; nothing after that.
    zainab.heard.length = 0;
    await chidi.delete(`/chat/channels/${c.id}/members/${id('zainab')}`).expect(204);
    await zainab.hears('channels', c.id);
    zainab.heard.length = own.heard.length = 0;
    await send(chidi, c.id, 'After you left').expect(201);
    await own.hears('message', c.id);
    await new Promise((r) => setTimeout(r, 200));
    expect(zainab.heard).toEqual([]);
    expect(kelechi.heard).toEqual([]);
    await people.zainab.get(`/chat/channels/${c.id}/messages`).expect(404);
  });

  it('says nothing about a message that was refused', async () => {
    const { chidi } = people;
    const c = await make(chidi, 'Refused');
    const own = await browser('chidi');
    await send(chidi, c.id, 'x', { threadId: randomUUID() }).expect(400);
    await send(chidi, c.id, 'fine').expect(201);
    await own.hears('message', c.id);
    expect(own.heard.filter((e) => e.type === 'message')).toMatchObject([{ seq: 1 }]);
  });

  it('gives back one copy of what was missed while disconnected', async () => {
    const { chidi, seun } = people;
    const talk = await direct(chidi, 'seun');
    const before = await browser('seun');
    const { body: known } = await send(chidi, talk.id, 'Before').expect(201);
    await before.hears('message', talk.id);
    before.socket.disconnect();
    await send(chidi, talk.id, 'While away').expect(201);
    const after = await browser('seun');
    await send(chidi, talk.id, 'Back').expect(201);
    await after.hears('message', talk.id);
    const missed = (await seun.get(`/chat/channels/${talk.id}/messages?after=${known.seq}`).expect(200)).body.items;
    expect(missed.map((m: any) => m.body)).toEqual(['While away', 'Back']);
  });

  it('marks as read without blocking an answer that is being saved', async () => {
    const { amara, seun } = people;
    const talk = await direct(amara, 'seun');
    const { seq } = (await send(amara, talk.id, 'Are you there?').expect(201)).body;
    const link = (await t.prisma.notification.findFirstOrThrow({ where: { userId: id('seun') }, orderBy: { id: 'desc' } })).link;
    // What saving an answer does, in its order, with the other request in the middle.
    const read = await t.prisma.$transaction(async (tx) => {
      await tx.channelMember.update({ where: { channelId_userId: { channelId: talk.id, userId: id('seun') } }, data: { muted: false } });
      const waiting = seun.post(`/chat/channels/${talk.id}/read`, { seq }).then((r) => r.status);
      await new Promise((r) => setTimeout(r, 400));
      await tx.notification.updateMany({ where: { userId: id('seun'), link, readAt: null }, data: { readAt: new Date() } });
      return { waiting };
    });
    expect(await read.waiting).toBe(204);
  });

  it('passes on typing to the others, and to no one outside', async () => {
    const { chidi } = people;
    const talk = await direct(chidi, 'amara');
    const [mine, theirs, outside] = await Promise.all([browser('chidi'), browser('amara'), browser('kelechi')]);
    outside.socket.emit('typing', talk.id);
    outside.socket.emit('typing', { evil: true });
    mine.socket.emit('typing', talk.id);
    await theirs.hears('typing', talk.id);
    expect(theirs.heard).toEqual([{ type: 'typing', channelId: talk.id, userId: id('chidi') }]);
    expect(mine.heard).toEqual([]);
  });

  it('shows who is here only while they are, and closes with the session', async () => {
    const { chidi, tunde } = people;
    const talk = await direct(chidi, 'zainab');
    const online = async () => (await chidi.get(`/chat/channels/${talk.id}`)).body.online;
    expect(await online()).toBe(false);
    const theirs = await browser('zainab');
    expect(await online()).toBe(true);
    await t.app.get(SessionService).revoke(t.prisma, { id: theirs.sessionId }, 'signed_out');
    await theirs.closes();
    for (let i = 0; i < 40 && (await online()); i++) await new Promise((r) => setTimeout(r, 50));
    expect(await online()).toBe(false);

    const suspended = await browser('kelechi');
    await tunde.post(`/employees/${id('kelechi')}/status`, { status: 'SUSPENDED', reason: 'test' }).expect((r) => expect(r.status).toBeLessThan(300));
    await suspended.closes();
  });
});
