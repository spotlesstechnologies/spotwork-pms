import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SessionService } from '../../src/identity/session.service.js';
import type { LiveEvent } from '../../src/live/live.dto.js';
import { createTestApp, type TestApp } from '../support/app.js';

type Caller = Awaited<ReturnType<TestApp['as']>>;
let t: TestApp;
let seun: Caller;
let zainab: Caller;
let bola: Caller; // another company of the group
let ceo: Caller;
let eat: string;
const sockets: Socket[] = [];
beforeAll(async () => {
  t = await createTestApp();
  [seun, zainab, bola, ceo] = await Promise.all([t.as('seun', 'WORKSPACE'), t.as('zainab', 'WORKSPACE'), t.as('bola', 'WORKSPACE'), t.as('adaeze', 'WORKSPACE')]);
  eat = (await t.prisma.team.findFirstOrThrow({ where: { leadId: t.userId('amara') } })).organisationId;
});
afterAll(async () => {
  sockets.forEach((s) => s.disconnect());
  await t.close();
});

const box = (more: object = {}) => ({ kind: 'BOX', x: 0, y: 0, w: 100, h: 50, z: 1, colour: 'blue', text: 'Box', ...more });
const make = async (more: object = {}) => (await seun.post('/whiteboards', { title: 'Ideas', ...more }).expect(201)).body;
const change = (who: Caller, id: string, since: number, ...changes: object[]) => who.post(`/whiteboards/${id}/changes`, { since, changes });
const share = (id: string, canEdit: boolean) => seun.post(`/whiteboards/${id}/shares`, { people: [{ personId: t.userId('zainab'), canEdit }] }).expect(200);

describe('who can open a board', () => {
  it('is only its owner at first, whatever role others hold', async () => {
    const b = await make();
    for (const who of [zainab, ceo]) {
      await who.get(`/whiteboards/${b.id}`).expect(404);
      await who.get(`/whiteboards/${b.id}/changes?since=0`).expect(404);
      await who.get(`/whiteboards/${b.id}/comments`).expect(404);
      await change(who, b.id, 0, { id: randomUUID(), item: box() }).expect(404);
      await who.post(`/whiteboards/${b.id}/copy`).expect(404);
    }
  });

  it('is whoever it is shared with, to look or to change', async () => {
    const b = await make();
    await share(b.id, false);
    expect((await zainab.get(`/whiteboards/${b.id}`).expect(200)).body).toMatchObject({ canEdit: false, isOwner: false });
    await change(zainab, b.id, 0, { id: randomUUID(), item: box() }).expect(403);
    await zainab.post(`/whiteboards/${b.id}/shares`, { people: [] }).expect(403);
    await share(b.id, true);
    await change(zainab, b.id, 0, { id: randomUUID(), item: box() }).expect(200);
    await zainab.patch(`/whiteboards/${b.id}`, { openToChange: false }).expect(403);
    await zainab.delete(`/whiteboards/${b.id}`).expect(403);
  });

  it('is the people of its place, where the owner works', async () => {
    const b = await make();
    await seun.patch(`/whiteboards/${b.id}`, { organisationId: eat, openToChange: false }).expect(200);
    expect((await zainab.get(`/whiteboards/${b.id}`).expect(200)).body.canEdit).toBe(false);
    await bola.get(`/whiteboards/${b.id}`).expect(404);
    await seun.patch(`/whiteboards/${b.id}`, { openToChange: true }).expect(200);
    expect((await zainab.get(`/whiteboards/${b.id}`).expect(200)).body.canEdit).toBe(true);
    const other = await t.prisma.project.findFirstOrThrow({ where: { members: { none: { userId: t.userId('seun') }, some: { userId: t.userId('bola') } } } });
    await seun.patch(`/whiteboards/${b.id}`, { projectId: other.id }).expect(404);
    await seun.patch(`/whiteboards/${b.id}`, { organisationId: other.organisationId }).expect(403);
  });

  it('is nobody once it is in the bin', async () => {
    const b = await make();
    await share(b.id, true);
    await seun.delete(`/whiteboards/${b.id}`).expect(204);
    await zainab.get(`/whiteboards/${b.id}`).expect(404);
    await change(seun, b.id, 0, { id: randomUUID(), item: box() }).expect(403);
    await seun.post(`/whiteboards/${b.id}/restore`).expect(200);
    await zainab.get(`/whiteboards/${b.id}`).expect(200);
    await seun.delete(`/whiteboards/${b.id}`).expect(204);
    await seun.delete(`/whiteboards/${b.id}`).expect(204);
    await seun.get(`/whiteboards/${b.id}`).expect(404);
  });
});

describe('what is on a board', () => {
  it('keeps the changes of everyone, and tells what came after', async () => {
    const b = await make();
    await share(b.id, true);
    const [one, two] = [randomUUID(), randomUUID()];
    const first = (await change(seun, b.id, b.seq, { id: one, item: box() }).expect(200)).body;
    await Promise.all([change(seun, b.id, first.seq, { id: one, item: box({ x: 50 }) }).expect(200), change(zainab, b.id, first.seq, { id: two, item: box({ text: 'Zainab' }) }).expect(200)]);
    const { body } = await seun.get(`/whiteboards/${b.id}/changes?since=${first.seq}`).expect(200);
    expect(body.seq).toBe(first.seq + 2);
    expect(body.items).toHaveLength(2);
    await change(zainab, b.id, body.seq, { id: one, item: null }).expect(200);
    expect((await seun.get(`/whiteboards/${b.id}/changes?since=${body.seq}`).expect(200)).body.items).toEqual([{ id: one, item: null }]);
    expect((await seun.get(`/whiteboards/${b.id}`).expect(200)).body.items.map((i: any) => i.id)).toEqual([two]);
    // Undone: it comes back.
    await change(zainab, b.id, body.seq + 1, { id: one, item: box() }).expect(200);
    expect((await seun.get(`/whiteboards/${b.id}`).expect(200)).body.items).toHaveLength(2);
  });

  it('takes only what a board can show, and never touches another board', async () => {
    const [b, other] = [await make(), await make()];
    for (const item of [box({ kind: 'SCRIPT' }), box({ colour: 'url(x)' }), box({ x: 1e9 }), box({ w: 0 }), box({ text: 'x'.repeat(2001) }), box({ kind: 'DRAWING', points: [1] }), box({ kind: 'LINE', from: 'nowhere' })]) {
      expect((await change(seun, b.id, 0, { id: randomUUID(), item })).body.code).toBe('INVALID_ITEM');
    }
    const id = randomUUID();
    await change(seun, other.id, 0, { id, item: box() }).expect(200);
    await change(seun, b.id, 0, { id, item: box({ text: 'Stolen' }) }).expect(400);
    await change(seun, b.id, 0, { id, item: null }).expect(200);
    expect((await seun.get(`/whiteboards/${other.id}`).expect(200)).body.items[0].item.text).toBe('Box');
    const extra = (await change(seun, b.id, 0, { id: randomUUID(), item: box({ onclick: 'x' }) }).expect(200)).body.items;
    expect(JSON.stringify(extra)).not.toContain('onclick');
  });

  it('begins from a template, and is copied with its lines joined', async () => {
    const { items } = (await seun.get('/whiteboards/templates').expect(200)).body;
    for (const { key } of items) expect((await make({ template: key })).items.length).toBeGreaterThan(3);
    const b = await make({ template: 'flowchart' });
    const copy = (await seun.post(`/whiteboards/${b.id}/copy`).expect(201)).body;
    const ids = new Set(copy.items.map((i: any) => i.id));
    expect(b.items.some((i: any) => ids.has(i.id))).toBe(false);
    const lines = copy.items.filter((i: any) => i.item.kind === 'LINE');
    expect(lines).toHaveLength(4);
    for (const l of lines) expect(ids.has(l.item.from) && ids.has(l.item.to)).toBe(true);
  });
});

it('comments are settled by those who may change the board, and deleted by their author or its owner', async () => {
  const b = await make();
  await share(b.id, false);
  const [c] = (await zainab.post(`/whiteboards/${b.id}/comments`, { body: 'Bigger?' }).expect(201)).body.items;
  expect((await seun.patch(`/whiteboards/${b.id}/comments/${c.id}`, { resolved: true }).expect(200)).body.items[0].resolved).toBe(true);
  const [mine] = (await seun.post(`/whiteboards/${b.id}/comments`, { body: 'Yes' }).expect(201)).body.items;
  await zainab.patch(`/whiteboards/${b.id}/comments/${mine.id}`, { resolved: true }).expect(403);
  await zainab.delete(`/whiteboards/${b.id}/comments/${mine.id}`).expect(403);
  await seun.delete(`/whiteboards/${b.id}/comments/${c.id}`).expect(204);
});

describe('live', () => {
  async function browser(name: string) {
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
    const hears = async (type: LiveEvent['type']) => {
      for (let i = 0; i < 100; i++) {
        const event = heard.find((e) => e.type === type);
        if (event) return event;
        await new Promise((r) => setTimeout(r, 30));
      }
      throw new Error(`No ${type}. Heard: ${JSON.stringify(heard)}`);
    };
    return { socket, heard, hears };
  }

  it('shows changes and pointers to those with the board open, until it is closed to them', async () => {
    const b = await make();
    await share(b.id, true);
    const [own, hers, his] = await Promise.all([browser('seun'), browser('zainab'), browser('bola')]);
    const join = (who: Caller, s: Socket) => who.post(`/whiteboards/${b.id}/join`, { connection: s.id });
    await join(seun, own.socket).expect(204);
    await join(zainab, hers.socket).expect(204);
    await join(bola, his.socket).expect(404);
    // Nobody lets in the connection of someone else.
    await join(seun, his.socket).expect(404);
    await change(seun, b.id, 0, { id: randomUUID(), item: box({ text: 'giraffe' }) }).expect(200);
    await hers.hears('whiteboard');
    expect(JSON.stringify(hers.heard)).not.toContain('giraffe');
    his.socket.emit('pointer', b.id, 1, 1);
    hers.socket.emit('pointer', b.id, 12.4, -7);
    expect(await own.hears('pointer')).toEqual({ type: 'pointer', boardId: b.id, userId: t.userId('zainab'), x: 12, y: -7 });
    expect(hers.heard.some((e) => e.type === 'pointer')).toBe(false);
    await seun.post(`/whiteboards/${b.id}/shares`, { people: [] }).expect(200);
    await hers.hears('whiteboardClosed');
    await join(seun, own.socket).expect(204);
    await join(zainab, hers.socket).expect(404);
    const before = hers.heard.length;
    await change(seun, b.id, 0, { id: randomUUID(), item: box() }).expect(200);
    for (let i = 0; i < 100 && own.heard.filter((e) => e.type === 'whiteboard').length < 2; i++) await new Promise((r) => setTimeout(r, 30));
    expect(own.heard.filter((e) => e.type === 'whiteboard')).toHaveLength(2);
    expect(hers.heard).toHaveLength(before);
    expect(his.heard).toEqual([]);
  });
});
