import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { CallsService } from '../../src/calls/calls.service.js';
import { SessionService } from '../../src/identity/session.service.js';
import type { LiveEvent } from '../../src/live/live.dto.js';
import { createTestApp, type TestApp } from '../support/app.js';

let t: TestApp;
type Caller = Awaited<ReturnType<TestApp['as']>>;
let ceo: Caller, seun: Caller, zainab: Caller;
const sockets: Socket[] = [];

beforeAll(async () => {
  t = await createTestApp();
  ceo = await t.as('adaeze');
  [seun, zainab] = await Promise.all([t.as('seun', 'WORKSPACE'), t.as('zainab', 'WORKSPACE')]);
});
afterEach(async () => {
  sockets.splice(0).forEach((s) => s.disconnect());
  await t.prisma.call.deleteMany();
  await t.prisma.liveConnection.deleteMany();
  await t.prisma.chatSetting.deleteMany();
});
afterAll(() => t.close());

const between = async (by: Caller, other: string) => (await by.post('/chat/conversations', { userIds: [t.userId(other)] }).expect(200)).body.id as string;
const ring = (by: Caller, channelId: string, seat = randomUUID(), video = false) => by.post('/calls', { channelId, video, seat });
const missed = async (by: Caller) => (await by.get('/notifications?pageSize=50').expect(200)).body.items.filter((n: any) => n.topic === 'CALLS');

/** Someone with SpotWork open. */
async function online(name: string) {
  const session = await t.app.get(SessionService).create(t.prisma, t.userId(name), 'WORKSPACE');
  const { port } = t.app.getHttpServer().address() as AddressInfo;
  const socket = io(`http://127.0.0.1:${port}`, { path: '/api/v1/live', transports: ['websocket'], auth: { token: session.accessToken }, reconnection: false, forceNew: true });
  sockets.push(socket);
  const heard: LiveEvent[] = [];
  socket.on('event', (e: LiveEvent) => heard.push(e));
  await new Promise<void>((resolve, reject) => {
    socket.on('connect', () => resolve());
    socket.on('connect_error', reject);
  });
  return async (type: 'call' | 'signal', callId: string, times = 1) => {
    for (let i = 0; i < 100; i++) {
      if (heard.filter((e) => e.type === type && 'callId' in e && e.callId === callId).length >= times) return;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error(`Never happened. Heard: ${JSON.stringify(heard)}`);
  };
}

describe('a call', () => {
  it('rings, is answered, introduces the two browsers, and leaves nothing of that behind', async () => {
    const hears = await online('seun');
    const channelId = await between(ceo, 'seun');
    const [here, there] = [randomUUID(), randomUUID()];
    const { body: call } = await ring(ceo, channelId, here, true).expect(201);
    expect(call).toMatchObject({ state: 'RINGING', outcome: null, video: true, mine: true, seat: here, person: { firstName: 'Seun' } });
    await hears('call', call.id);
    expect((await seun.get('/calls/current').expect(200)).body).toMatchObject({ total: 1, items: [{ id: call.id, mine: false, seat: null, person: { firstName: 'Adaeze' } }] });
    // Nothing is passed on before the other person agrees.
    await ceo.post(`/calls/${call.id}/signals`, { seat: here, data: 'early' }).expect(409);

    expect((await ceo.post(`/calls/${call.id}/answer`, { seat: here }).expect(409)).body.code).toBe('NOT_YOURS');
    expect((await seun.post(`/calls/${call.id}/answer`, { seat: there }).expect(200)).body).toMatchObject({ state: 'ACTIVE', seat: there });
    await seun.post(`/calls/${call.id}/answer`, { seat: there }).expect(200);
    expect((await seun.post(`/calls/${call.id}/answer`, { seat: randomUUID() }).expect(409)).body.code).toBe('ANSWERED_ELSEWHERE');

    // A description of sound and pictures is longer than PostgreSQL can carry in a notice.
    const long = 'x'.repeat(20_000);
    await ceo.post(`/calls/${call.id}/signals`, { seat: here, data: long }).expect(204);
    await hears('signal', call.id);
    await ceo.post(`/calls/${call.id}/signals`, { seat: here, data: 'second' }).expect(204);
    const read = async (by: Caller, seat: string, after = 0) => (await by.get(`/calls/${call.id}/signals?seat=${seat}&after=${after}`).expect(200)).body.items;
    const got = await read(seun, there);
    expect(got.map((s: any) => s.data)).toEqual([long, 'second']);
    expect(await read(seun, there, got[1].id)).toEqual([]);
    expect(await read(ceo, here)).toEqual([]);
    await seun.post(`/calls/${call.id}/signals`, { seat: randomUUID(), data: 'other window' }).expect(409);
    await seun.post(`/calls/${call.id}/signals`, { seat: there, data: 'x'.repeat(30_001) }).expect(400);

    expect((await seun.post(`/calls/${call.id}/end`).expect(200)).body).toMatchObject({ state: 'ENDED', outcome: 'ANSWERED' });
    await ceo.post(`/calls/${call.id}/end`).expect(200);
    await hears('call', call.id, 3);
    expect(await t.prisma.callSignal.count()).toBe(0);
    expect(await missed(seun)).toEqual([]);
    expect((await ceo.get('/calls/current')).body.total).toBe(0);
  });

  it('is only for the two people of the conversation', async () => {
    await online('seun');
    const channelId = await between(ceo, 'seun');
    expect((await ring(zainab, channelId).expect(404)).body.code).toBe('NOT_FOUND');
    const { body: call } = await ring(ceo, channelId).expect(201);
    const seat = randomUUID();
    await zainab.get(`/calls/${call.id}`).expect(404);
    await zainab.post(`/calls/${call.id}/answer`, { seat }).expect(404);
    await zainab.post(`/calls/${call.id}/end`).expect(404);
    await zainab.post(`/calls/${call.id}/here`, { seat }).expect(404);
    await zainab.get(`/calls/${call.id}/signals?seat=${seat}`).expect(404);
    expect((await zainab.get('/calls/current')).body.total).toBe(0);
    const { body: group } = await ceo.post('/chat/conversations', { userIds: [t.userId('seun'), t.userId('zainab')] }).expect(200);
    expect((await ring(ceo, group.id).expect(409)).body.code).toBe('TWO_PEOPLE');
  });

  it('can be declined, and taken back before it is answered', async () => {
    await online('seun');
    const channelId = await between(ceo, 'seun');
    const first = (await ring(ceo, channelId).expect(201)).body;
    expect((await seun.post(`/calls/${first.id}/end`).expect(200)).body.outcome).toBe('DECLINED');
    const before = (await missed(seun)).length;
    const second = (await ring(ceo, channelId).expect(201)).body;
    expect((await ceo.post(`/calls/${second.id}/end`).expect(200)).body.outcome).toBe('CANCELLED');
    expect((await seun.post(`/calls/${second.id}/answer`, { seat: randomUUID() }).expect(409)).body.code).toBe('CALL_OVER');
    const news = await missed(seun);
    expect(news).toHaveLength(before + 1);
    expect(news[0]).toMatchObject({ title: 'You missed a call from Adaeze Obi', detail: 'Audio call', link: `/chat/${channelId}` });
  });

  it('is over at once when the other person is away or busy, and does not break do not disturb', async () => {
    const channelId = await between(ceo, 'seun');
    expect((await ring(ceo, channelId).expect(201)).body).toMatchObject({ state: 'ENDED', outcome: 'MISSED' });

    await Promise.all([online('seun'), online('zainab'), online('adaeze')]);
    const { body: call } = await ring(seun, await between(seun, 'zainab')).expect(201);
    expect((await ring(ceo, channelId).expect(201)).body).toMatchObject({ state: 'ENDED', outcome: 'BUSY' });
    expect((await ring(seun, channelId).expect(409)).body.code).toBe('IN_A_CALL');
    await seun.post(`/calls/${call.id}/end`).expect(200);

    await seun.patch('/chat/settings/mine', { quietMinutes: 60 }).expect(200);
    expect((await ring(ceo, channelId).expect(409)).body.code).toBe('QUIET');
  });

  it('is never two at once, even when both ring at the same moment', async () => {
    await Promise.all([online('seun'), online('adaeze')]);
    const channelId = await between(ceo, 'seun');
    const both = await Promise.all([ring(ceo, channelId), ring(seun, channelId)]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await t.prisma.call.count({ where: { state: 'RINGING' } })).toBe(1);
  });

  it('does not outlive the browsers in it, and is forgotten after a day', async () => {
    await online('seun');
    const calls = t.app.get(CallsService);
    const channelId = await between(ceo, 'seun');
    const [here, there] = [randomUUID(), randomUUID()];
    const { body: rung } = await ring(ceo, channelId, here).expect(201);
    await calls.sweep(Date.now() + 40_000);
    expect((await ceo.get(`/calls/${rung.id}`)).body.state).toBe('RINGING');
    await calls.sweep(Date.now() + 60_000);
    expect((await ceo.get(`/calls/${rung.id}`)).body).toMatchObject({ state: 'ENDED', outcome: 'MISSED' });

    const { body: call } = await ring(ceo, channelId, here).expect(201);
    await seun.post(`/calls/${call.id}/answer`, { seat: there }).expect(200);
    const age = () => t.prisma.call.update({ where: { id: call.id }, data: { callerSeenAt: new Date(Date.now() - 100_000), calleeSeenAt: new Date(Date.now() - 100_000) } });
    await age();
    await ceo.post(`/calls/${call.id}/here`, { seat: here }).expect(200);
    await seun.post(`/calls/${call.id}/here`, { seat: there }).expect(200);
    await calls.sweep();
    expect((await ceo.get(`/calls/${call.id}`)).body.state).toBe('ACTIVE');
    await age();
    // Another window saying so does not count.
    await seun.post(`/calls/${call.id}/here`, { seat: randomUUID() }).expect(200);
    await calls.sweep();
    expect((await ceo.get(`/calls/${call.id}`)).body).toMatchObject({ state: 'ENDED', outcome: 'ANSWERED' });
    await calls.sweep(Date.now() + 25 * 3_600_000);
    expect(await t.prisma.call.count()).toBe(0);
  });

  it('needs no helpers within one network', async () => {
    expect((await seun.get('/calls/setup').expect(200)).body).toEqual({ iceServers: [], ringSeconds: 40 });
  });
});
