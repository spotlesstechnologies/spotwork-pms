import { randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import type { IncomingMessage } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FilesService } from '../../src/files/files.service.js';
import { createTestApp, type TestApp } from '../support/app.js';
import { fakeClamd, VIRUS } from '../support/clamd.js';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const OGG = 'OggS and then sound';

let t: TestApp;
let clamd: Awaited<ReturnType<typeof fakeClamd>>;
beforeAll(async () => {
  clamd = await fakeClamd();
  t = await createTestApp({ CLAMAV_HOST: '127.0.0.1', CLAMAV_PORT: clamd.port, MAX_FILE_MB: '1' });
});
afterAll(async () => {
  await t.close();
  await clamd.close();
});

const stored = async () => (await readdir(t.storage, { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).map((f) => f.name);
const send = async (name: string, file = 'notes.txt', body: Buffer | string = 'Some words') => {
  const who = await t.as(name);
  const { id } = (await who.upload(file, body).expect(201)).body;
  return { who, id: id as string };
};
const task = () =>
  t.prisma.task.findFirstOrThrow({
    where: { project: { archivedAt: null, AND: ['zainab', 'chidi'].map((n) => ({ members: { some: { userId: t.userId(n), role: { not: 'VIEWER' as const } } } })) } },
    include: { project: { include: { members: true } } },
  });

describe('uploading', () => {
  it('keeps a file and tells what it is from its contents', async () => {
    const zainab = await t.as('zainab');
    const res = await zainab.upload('Logo.png', PNG).expect(201);
    expect(res.body).toMatchObject({ name: 'Logo.png', size: PNG.length, mime: 'image/png', seconds: null, scanned: true, uploadedBy: { firstName: 'Zainab' } });
    expect(clamd.state.received.at(-1)!.equals(PNG)).toBe(true);
    expect(await stored()).toContain(res.body.id);
    // A web page called a picture is not one.
    expect((await zainab.upload('photo.png', '<script>alert(1)</script>').expect(201)).body.mime).toBe('application/octet-stream');
  });

  it('gives it back whole, as a download that can do nothing in a browser', async () => {
    const big = Buffer.alloc(700_000, 'spotwork ');
    const { who, id } = await send('zainab', "Émeka's plan (1).bin", big);
    const res = await who
      .get(`/files/${id}/content`)
      .buffer(true)
      .parse((r, done) => {
        const parts: Buffer[] = [];
        const stream = r as unknown as IncomingMessage;
        stream.on('data', (d: Buffer) => parts.push(d));
        stream.on('end', () => done(null, Buffer.concat(parts)));
      })
      .expect(200);
    expect((res.body as Buffer).equals(big)).toBe(true);
    expect(res.headers).toMatchObject({
      'content-length': '700000',
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; sandbox",
      'content-disposition': "attachment; filename*=UTF-8''%C3%89meka%27s%20plan%20%281%29.bin",
    });
  });

  it('refuses a virus, and keeps nothing of it', async () => {
    const before = await stored();
    const res = await (await t.as('zainab')).upload('invoice.pdf', `%PDF- ${VIRUS}`).expect(422);
    expect(res.body.code).toBe('FILE_INFECTED');
    expect(await stored()).toEqual(before);
    expect(await t.prisma.storedFile.count({ where: { name: 'invoice.pdf' } })).toBe(0);
  });

  it('refuses every file while the scanner gives no clear answer', async () => {
    const zainab = await t.as('zainab');
    for (const answer of ['', 'INSTREAM size limit exceeded. ERROR', 'stream: OK, probably']) {
      clamd.state.answer = answer;
      expect((await zainab.upload('fine.txt', 'fine').expect(503)).body.code).toBe('SCANNER_DOWN');
    }
    clamd.state.answer = null;
    expect(await t.prisma.storedFile.count({ where: { name: 'fine.txt' } })).toBe(0);
  });

  it('refuses programs, whatever hides their name', async () => {
    const zainab = await t.as('zainab');
    for (const name of ['setup.exe', 'SETUP.EXE', 'run.ps1. ', 'a\u202Etxt.exe', 'folder/x.bat', 'photo.jpg.js', 'shortcut.l\u200Bnk']) {
      expect((await zainab.upload(name, 'x').expect(400)).body.code, name).toBe('FILE_TYPE_BLOCKED');
    }
    expect((await zainab.upload('../../etc/pass\u0000wd', 'x').expect(201)).body.name).toBe('passwd');
  });

  it('refuses a file that is empty, too large, or not sent as one', async () => {
    const zainab = await t.as('zainab');
    expect((await zainab.get('/files/limits')).body).toEqual({ maxBytes: 1024 * 1024 });
    expect((await zainab.upload('none.txt', '').expect(400)).body.code).toBe('EMPTY_FILE');
    expect((await zainab.upload('big.bin', Buffer.alloc(1024 * 1024 + 1)).expect(413)).body.code).toBe('FILE_TOO_LARGE');
    await zainab.upload('fits.bin', Buffer.alloc(1024 * 1024, 1)).expect(201);
    expect((await zainab.post('/files?name=a.txt', { a: 1 }).expect(415)).body.code).toBe('NOT_A_FILE');
  });

  it('keeps only sound as a voice note', async () => {
    const zainab = await t.as('zainab');
    expect((await zainab.upload('note.ogg', OGG, '&seconds=12').expect(201)).body).toMatchObject({ mime: 'audio/ogg', seconds: 12 });
    expect((await zainab.upload('note.ogg', PNG, '&seconds=12').expect(400)).body.code).toBe('NOT_A_RECORDING');
    await zainab.upload('note.ogg', OGG, '&seconds=601').expect(400);
  });

  it('is private until it is used, even from the CEO', async () => {
    const { who, id } = await send('zainab');
    await who.get(`/files/${id}/content`).expect(200);
    for (const name of ['adaeze', 'tunde', 'chidi']) await (await t.as(name)).get(`/files/${id}/content`).expect(404);
  });

  it('stops at 50 files nobody has used', async () => {
    const { userId, ...seun } = { ...(await t.as('seun')), userId: t.userId('seun') };
    await t.prisma.storedFile.createMany({
      data: Array.from({ length: 50 }, () => ({ id: randomUUID(), name: 'x', size: 1, mime: 'x', sha256: 'x'.repeat(64), uploadedById: userId })),
    });
    expect((await seun.upload('one-more.txt', 'x').expect(409)).body.code).toBe('TOO_MANY_UPLOADS');
    await t.prisma.storedFile.deleteMany({ where: { uploadedById: userId } });
  });
});

describe('files on a task', () => {
  it('open for everyone who can see the task, and nobody else', async () => {
    const { id: taskId, project } = await task();
    const { who, id } = await send('zainab', 'brief.txt');
    const res = await who.post(`/tasks/${taskId}/files`, { fileIds: [id] }).expect(201);
    expect(res.body.files).toEqual([expect.objectContaining({ id, name: 'brief.txt', canDelete: true })]);
    expect(res.body.activity[0]).toMatchObject({ field: 'file', to: 'brief.txt' });
    await (await t.as('chidi')).get(`/files/${id}/content`).expect(200);
    expect(project.members.some((m) => m.userId === t.userId('ibrahim'))).toBe(false);
    await (await t.as('ibrahim')).get(`/files/${id}/content`).expect(404);
  });

  it('can be used once, and only by whoever uploaded them', async () => {
    const { id: taskId } = await task();
    const { who, id } = await send('zainab');
    const chidi = await t.as('chidi');
    expect((await chidi.post(`/tasks/${taskId}/files`, { fileIds: [id] }).expect(400)).body.code).toBe('INVALID_FILE');
    await who.post(`/tasks/${taskId}/files`, { fileIds: [id] }).expect(201);
    await who.post(`/tasks/${taskId}/files`, { fileIds: [id] }).expect(400);
    await who.post(`/tasks/${taskId}/files`, { fileIds: [randomUUID()] }).expect(400);
  });

  it('are taken away by their owner or a manager, for good', async () => {
    const { id: taskId } = await task();
    const { who: chidi, id: theirs } = await send('chidi');
    const { who: zainab, id } = await send('zainab');
    await chidi.post(`/tasks/${taskId}/files`, { fileIds: [theirs] }).expect(201);
    await zainab.post(`/tasks/${taskId}/files`, { fileIds: [id] }).expect(201);
    await zainab.delete(`/tasks/${taskId}/files/${theirs}`).expect(403);
    await chidi.delete(`/tasks/${taskId}/files/${id}`).expect(204);
    await zainab.get(`/files/${id}/content`).expect(404);
    expect(await stored()).toContain(id);
    await t.app.get(FilesService).tidy();
    expect(await stored()).not.toContain(id);
    expect(await stored()).toContain(theirs);
  });
});

describe('the list of documents', () => {
  it('holds what someone could open where it is, says where, and nothing else', async () => {
    const { id: taskId, number, title, project } = await task();
    const { who: zainab, id } = await send('zainab', 'supplier-list.txt');
    const list = async (name: string, query = 'search=SUPPLIER') => (await (await t.as(name)).get(`/files?${query}`).expect(200)).body;
    // Not used yet, so not even its owner finds it.
    expect((await list('zainab')).total).toBe(0);
    await zainab.post(`/tasks/${taskId}/files`, { fileIds: [id] }).expect(201);
    const ref = `${project.key}-${number}`;
    for (const name of ['zainab', 'chidi']) {
      expect((await list(name)).items).toEqual([expect.objectContaining({ id, name: 'supplier-list.txt', place: `${ref}, ${title}`, link: `/tasks/${ref}` })]);
    }
    expect((await list('ibrahim')).total).toBe(0);
    expect((await list('zainab', `search=supplier&organisationId=${project.organisationId}`)).total).toBe(1);
    expect((await list('zainab', `search=supplier&organisationId=${randomUUID()}`)).total).toBe(0);
  });

  it('keeps what is sent in a conversation to the people in it, and leaves out voice notes', async () => {
    const zainab = await t.as('zainab');
    const { body: talk } = await zainab.post('/chat/conversations', { userIds: [t.userId('chidi')] }).expect(200);
    const { id } = await send('zainab', 'private-offer.txt');
    const { body: note } = await zainab.upload('private-note.ogg', OGG, '&seconds=3').expect(201);
    await zainab.post(`/chat/channels/${talk.id}/messages`, { body: 'Here', fileIds: [id, note.id], clientId: randomUUID() }).expect(201);
    const names = async (name: string) => (await (await t.as(name)).get('/files?search=private-').expect(200)).body.items.map((f: { name: string }) => f.name);
    expect(await names('zainab')).toEqual(['private-offer.txt']);
    expect(await names('chidi')).toEqual(['private-offer.txt']);
    const [found] = (await (await t.as('chidi')).get('/files?search=private-').expect(200)).body.items;
    expect(found).toMatchObject({ place: expect.stringMatching(/^Zainab /), link: `/chat/${talk.id}` });
    // Not even the CEO, nor an administrator.
    for (const name of ['adaeze', 'tunde', 'seun']) expect(await names(name)).toEqual([]);
  });
});

describe('files on a report', () => {
  it('follow the report: its author, their manager, and nobody beside them', async () => {
    const day = new Date(Date.now() + 3_600_000).toISOString().slice(0, 10);
    const a = await send('zainab', 'a.txt');
    const b = await send('zainab', 'b.txt');
    const submit = async (fileIds?: string[]) => {
      const res = await a.who.post('/daily-reports', { date: day, summary: 'Tested uploads', plans: 'More of it', fileIds }).expect(200);
      return res.body.files.map((f: any) => f.name).sort();
    };
    expect(await submit([a.id, b.id])).toEqual(['a.txt', 'b.txt']);
    // Left out, nothing changes. Given, the list is complete.
    expect(await submit()).toEqual(['a.txt', 'b.txt']);
    expect(await submit([b.id])).toEqual(['b.txt']);
    await a.who.get(`/files/${a.id}/content`).expect(404);

    const { managerId } = await t.prisma.employeeProfile.findUniqueOrThrow({ where: { userId: t.userId('zainab') } });
    const manager = [...t.seed.users].find(([, id]) => id === managerId)![0];
    await (await t.as(manager)).get(`/files/${b.id}/content`).expect(200);
    for (const name of ['seun', 'bola']) await (await t.as(name)).get(`/files/${b.id}/content`).expect(404);
  });
});

describe('files in chat', () => {
  const talk = async () => {
    const zainab = await t.as('zainab');
    const { id } = (await zainab.post('/chat/conversations', { userIds: [t.userId('seun')] })).body;
    const say = (body: object) => zainab.post(`/chat/channels/${id}/messages`, { clientId: randomUUID(), body: '', ...body });
    return { zainab, id: id as string, say };
  };

  it('need no words, and stay between the people in the conversation', async () => {
    const { say } = await talk();
    await say({}).expect(400);
    const { id } = await send('zainab', 'holiday.png', PNG);
    const sent = await say({ fileIds: [id] }).expect(201);
    expect(sent.body).toMatchObject({ body: '', files: [{ id, mime: 'image/png' }] });
    const seun = await t.as('seun');
    await seun.get(`/files/${id}/content`).expect(200);
    expect((await seun.get('/chat/messages?search=holiday')).body.items.map((x: any) => x.message.id)).toContain(sent.body.id);
    for (const name of ['adaeze', 'tunde', 'chidi']) await (await t.as(name)).get(`/files/${id}/content`).expect(404);
    expect((await say({ forwardId: sent.body.id }).expect(400)).body.code).toBe('NOTHING_TO_FORWARD');
  });

  it('are there once when the message is sent twice', async () => {
    const { say } = await talk();
    const { id } = await send('zainab');
    const same = { clientId: randomUUID(), fileIds: [id] };
    const one = await say(same).expect(201);
    const two = await say(same).expect(201);
    expect(two.body.id).toBe(one.body.id);
    expect(two.body.files).toHaveLength(1);
  });

  it('go with the message when it is deleted', async () => {
    const { zainab, id: channelId, say } = await talk();
    const { id } = await send('zainab');
    const { body } = await say({ body: 'Here', fileIds: [id] }).expect(201);
    await zainab.delete(`/chat/channels/${channelId}/messages/${body.id}`).expect(204);
    await (await t.as('seun')).get(`/files/${id}/content`).expect(404);
    await zainab.get(`/files/${id}/content`).expect(404);
    expect((await zainab.get(`/chat/channels/${channelId}/messages/${body.id}`)).body.files).toEqual([]);
  });
});

describe('tidying', () => {
  it('deletes what was never used after a day, and nothing else', async () => {
    const old = await send('zainab');
    const fresh = await send('zainab');
    const used = await send('zainab');
    await used.who.post(`/tasks/${(await task()).id}/files`, { fileIds: [used.id] }).expect(201);
    await t.prisma.storedFile.updateMany({ where: { id: { in: [old.id, used.id] } }, data: { createdAt: new Date(Date.now() - 25 * 3_600_000) } });
    await t.app.get(FilesService).tidy();
    const left = await stored();
    expect(left).not.toContain(old.id);
    expect(left).toEqual(expect.arrayContaining([fresh.id, used.id]));
    expect(await t.prisma.storedFile.count({ where: { id: old.id } })).toBe(0);
  });

  it('can trust that no file is ever in two places', async () => {
    const { id } = await send('zainab');
    const report = await t.prisma.dailyReport.findFirstOrThrow();
    await expect(t.prisma.storedFile.update({ where: { id }, data: { taskId: (await task()).id, reportId: report.id } })).rejects.toThrow();
  });
});
