import { readdir } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FilesService } from '../../src/files/files.service.js';
import { LibraryService } from '../../src/library/library.service.js';
import { createTestApp, type TestApp } from '../support/app.js';

type Caller = Awaited<ReturnType<TestApp['as']>>;
let t: TestApp;
let adaeze: Caller; // CEO
let halima: Caller; // HR, looks after documents for the whole group
let chidi: Caller; // department head
let seun: Caller; // works in that department
let bola: Caller; // another company of the group
let grace: Caller; // contractor
let eat: string;
let root: string;
let department: { kind: string; placeId: string };
let project: { id: string; member: Caller; viewer: Caller };
const MINE = { kind: 'PERSONAL' };

beforeAll(async () => {
  t = await createTestApp();
  [adaeze, halima, chidi, seun, bola, grace] = await Promise.all([t.as('adaeze'), t.as('halima'), t.as('chidi', 'WORKSPACE'), t.as('seun', 'WORKSPACE'), t.as('bola', 'WORKSPACE'), t.as('grace', 'WORKSPACE')]);
  root = (await t.prisma.organisation.findFirstOrThrow({ where: { slug: 'spotless' } })).id;
  const team = await t.prisma.team.findFirstOrThrow({ where: { leadId: t.userId('amara') } });
  eat = team.organisationId;
  department = { kind: 'DEPARTMENT', placeId: team.departmentId };
  const { id } = await t.prisma.project.create({ data: { name: 'Paper trail', key: 'PAPER', organisationId: eat, ownerId: t.userId('amara'), members: { create: [{ userId: t.userId('grace'), role: 'MEMBER' }, { userId: t.userId('bola'), role: 'VIEWER' }] } } });
  project = { id, member: grace, viewer: bola };
});
afterAll(() => t.close());

const send = async (who: Caller, name = 'Plan.txt', words = 'First words') => (await who.upload(name, words).expect(201)).body.id as string;
const add = async (who: Caller, place: object, name?: string, more: object = {}) => (await who.post('/library/documents', { ...place, ...more, fileIds: [await send(who, name)] }).expect(201)).body.ids[0] as string;
const folder = async (who: Caller, place: object, name: string, parentId?: string) => (await who.post('/library/folders', { ...place, name, parentId }).expect(201)).body.id as string;
const contents = async (who: Caller, place: object, more: object = {}) => (await who.get(`/library/contents?${new URLSearchParams({ ...place, ...more })}`).expect(200)).body;
const names = async (who: Caller, place: object, more: object = {}) => (await contents(who, place, more)).items.map((d: any) => d.name);
const doc = async (who: Caller, id: string) => (await who.get(`/library/documents/${id}`).expect(200)).body;
const words = async (who: Caller, fileId: string) => (await who.get(`/files/${fileId}/content`).buffer(true).parse((r, done) => { let s = ''; r.on('data', (d) => (s += d)); r.on('end', () => done(null, s)); }).expect(200)).body;

describe('who opens what', () => {
  it('keeps private files to their owner, whatever the role of others', async () => {
    const id = await add(seun, MINE, 'Payslip.txt');
    const { file } = await doc(seun, id);
    expect(await names(seun, MINE)).toContain('Payslip.txt');
    for (const other of [adaeze, halima, chidi]) {
      await other.get(`/library/documents/${id}`).expect(404);
      await other.get(`/files/${file.id}/content`).expect(404);
      await other.patch(`/library/documents/${id}`, { name: 'Found' }).expect(404);
      await other.delete(`/library/documents/${id}`).expect(404);
      expect((await other.get('/files?search=Payslip').expect(200)).body.total).toBe(0);
      // Asking for someone else's private files gives one's own.
      expect(await names(other, { ...MINE, placeId: t.userId('seun') })).not.toContain('Payslip.txt');
    }
    expect((await seun.get('/files?search=Payslip').expect(200)).body.items[0]).toMatchObject({ place: 'My files', link: `/documents/${id}` });
    // Others read the audit log.
    expect(JSON.stringify(await t.prisma.auditLog.findMany({ where: { resourceType: 'document' } }))).not.toContain('Payslip');
  });

  it('lets a company read its files, and those who look after them add', async () => {
    const place = { kind: 'COMPANY', placeId: eat };
    const id = await add(halima, place, 'Safety rules.txt');
    expect(await doc(seun, id)).toMatchObject({ name: 'Safety rules.txt', canDelete: false, place: { canWrite: false, canManage: false } });
    await seun.post('/library/documents', { ...place, fileIds: [await send(seun)] }).expect(403);
    await seun.post('/library/folders', { ...place, name: 'Mine' }).expect(403);
    await seun.patch(`/library/documents/${id}`, { name: 'Other' }).expect(403);
    // A company of the same group beside it, and a contractor.
    for (const other of [bola, grace]) await other.get(`/library/documents/${id}`).expect(404);
    // What the parent company shares reaches those below.
    const wide = await add(halima, { kind: 'COMPANY', placeId: root }, 'Group policy.txt');
    await seun.get(`/library/documents/${wide}`).expect(200);
    await bola.get(`/library/documents/${wide}`).expect(200);
    await grace.get(`/library/documents/${wide}`).expect(404);
  });

  it('lets a department work on its files together', async () => {
    const id = await add(seun, department, 'Runbook.txt');
    expect(await names(chidi, department)).toContain('Runbook.txt');
    await bola.get(`/library/contents?${new URLSearchParams(department)}`).expect(404);
    const other = await add(chidi, department, 'Budget.txt');
    // Anyone there renames and adds versions; only whoever added it, or looks after the place, deletes.
    await seun.patch(`/library/documents/${other}`, { name: 'Budget 2027.txt' }).expect(204);
    await seun.delete(`/library/documents/${other}`).expect(403);
    await chidi.delete(`/library/documents/${id}`).expect(204);
  });

  it('follows the people of a project, and stops with it', async () => {
    const place = { kind: 'PROJECT', placeId: project.id };
    const id = await add(project.member, place, 'Drawing.txt');
    expect(await doc(project.viewer, id)).toMatchObject({ place: { name: 'Paper trail', canWrite: false } });
    await project.viewer.post('/library/folders', { ...place, name: 'Mine' }).expect(403);
    await seun.get(`/library/documents/${id}`).expect(404);
    await t.prisma.project.update({ where: { id: project.id }, data: { archivedAt: new Date() } });
    await project.member.get(`/library/documents/${id}`).expect(200);
    await project.member.patch(`/library/documents/${id}`, { name: 'Late' }).expect(403);
    await t.prisma.project.update({ where: { id: project.id }, data: { archivedAt: null } });
    await t.prisma.projectMember.delete({ where: { projectId_userId: { projectId: project.id, userId: t.userId('bola') } } });
    await project.viewer.get(`/library/documents/${id}`).expect(404);
  });

  it('lists the places of the caller, own files first', async () => {
    const { items } = (await seun.get('/library/places').expect(200)).body;
    expect(items[0]).toMatchObject({ kind: 'PERSONAL', id: t.userId('seun') });
    // Companies they work for and those above, up to the group. Seun also works at SpotCloud, Zainab only at SpotEat.
    const companies = async (who: Caller) => {
      const ids = (await who.get('/library/places').expect(200)).body.items.filter((p: any) => p.kind === 'COMPANY').map((p: any) => p.id);
      return (await t.prisma.organisation.findMany({ where: { id: { in: ids } }, select: { slug: true } })).map((o) => o.slug).sort();
    };
    expect(await companies(seun)).toEqual(['spotcloud', 'spoteat', 'spotless']);
    expect(await companies(await t.as('zainab', 'WORKSPACE'))).toEqual(['spoteat', 'spotless']);
    expect(items.map((p: any) => p.id)).toContain(department.placeId);
    expect((await grace.get('/library/places').expect(200)).body.items.map((p: any) => p.kind)).not.toContain('COMPANY');
  });
});

describe('folders', () => {
  it('puts folders into folders, and refuses what cannot be', async () => {
    const outer = await folder(seun, MINE, 'Contracts');
    const inner = await folder(seun, MINE, '2027', outer);
    const id = await add(seun, MINE, 'Lease.txt', { folderId: inner });
    expect(await contents(seun, MINE, { folderId: inner })).toMatchObject({ path: [{ name: 'Contracts' }, { name: '2027' }], items: [{ name: 'Lease.txt' }], total: 1 });
    expect((await contents(seun, MINE)).folders).toContainEqual({ id: outer, name: 'Contracts', holds: 1 });
    expect(await names(seun, MINE)).not.toContain('Lease.txt');
    // A search covers the whole place.
    expect(await names(seun, MINE, { search: 'lease' })).toEqual(['Lease.txt']);
    expect((await seun.post('/library/folders', { ...MINE, name: 'contracts' }).expect(409)).body.code).toBe('FOLDER_EXISTS');
    expect((await seun.patch(`/library/folders/${outer}`, { parentId: inner }).expect(400)).body.code).toBe('INVALID_FOLDER');
    expect((await seun.patch(`/library/folders/${outer}`, { parentId: outer }).expect(400)).body.code).toBe('INVALID_FOLDER');
    expect((await seun.delete(`/library/folders/${inner}`).expect(409)).body.code).toBe('FOLDER_NOT_EMPTY');
    // Not into a folder of another place.
    const elsewhere = await folder(seun, department, 'Shared');
    await seun.patch(`/library/documents/${id}`, { folderId: elsewhere }).expect(404);
    await seun.patch(`/library/folders/${inner}`, { parentId: elsewhere }).expect(404);
    await seun.patch(`/library/documents/${id}`, { folderId: null }).expect(204);
    expect(await names(seun, MINE)).toContain('Lease.txt');
    await seun.delete(`/library/folders/${inner}`).expect(204);
    await chidi.patch(`/library/folders/${outer}`, { name: 'Seen' }).expect(404);
    expect((await seun.get('/library/folders?kind=PERSONAL').expect(200)).body.items).toEqual([{ id: outer, name: 'Contracts', parentId: null, depth: 0 }]);
  });

  it('is eight deep at most, also when a whole branch is moved', async () => {
    let parent: string | undefined;
    for (let n = 1; n <= 8; n++) parent = await folder(chidi, MINE, `Level ${n}`, parent);
    expect((await chidi.post('/library/folders', { ...MINE, name: 'Level 9', parentId: parent }).expect(409)).body.code).toBe('TOO_DEEP');
    const other = await folder(chidi, MINE, 'Beside');
    const [top] = (await contents(chidi, MINE)).folders.filter((f: any) => f.name === 'Level 1');
    expect((await chidi.patch(`/library/folders/${top.id}`, { parentId: other }).expect(409)).body.code).toBe('TOO_DEEP');
  });

  it('makes no loop when two folders are moved into each other at once', async () => {
    const [a, b] = [await folder(bola, MINE, 'A'), await folder(bola, MINE, 'B')];
    const answers = await Promise.all([bola.patch(`/library/folders/${a}`, { parentId: b }), bola.patch(`/library/folders/${b}`, { parentId: a })]);
    expect(answers.map((r) => r.status).sort()).toEqual([204, 400]);
    expect((await bola.get('/library/folders?kind=PERSONAL').expect(200)).body.items).toHaveLength(2);
  });
});

describe('versions', () => {
  it('keeps every version, and brings an earlier one back without losing the later', async () => {
    const id = await add(seun, department, 'Offer.txt');
    await chidi.post(`/library/documents/${id}/versions`, { fileId: await send(chidi, 'Offer new.txt', 'Second words'), note: 'New prices' }).expect(204);
    let d = await doc(seun, id);
    expect(d).toMatchObject({ name: 'Offer.txt', version: 2, versions: [{ number: 2, note: 'New prices', by: { firstName: 'Chidi' }, restores: null }, { number: 1, by: { firstName: 'Seun' } }] });
    expect(await words(seun, d.file.id)).toBe('Second words');
    expect(await words(seun, d.versions[1].file.id)).toBe('First words');
    // Only the current version is in the list of all files.
    expect((await seun.get('/files?search=Offer').expect(200)).body.items).toEqual([expect.objectContaining({ id: d.file.id, name: 'Offer.txt' })]);
    expect((await seun.post(`/library/documents/${id}/versions/2/restore`).expect(409)).body.code).toBe('CURRENT_VERSION');
    await seun.post(`/library/documents/${id}/versions/9/restore`).expect(404);
    await seun.post(`/library/documents/${id}/versions/1/restore`).expect(204);
    d = await doc(seun, id);
    expect(d.versions.map((v: any) => [v.number, v.restores])).toEqual([[3, 1], [2, null], [1, null]]);
    expect(await words(seun, d.file.id)).toBe('First words');
    for (const v of d.versions) await bola.get(`/files/${v.file.id}/content`).expect(404);
  });

  it('loses none that are added at the same moment', async () => {
    const id = await add(seun, department, 'Busy.txt');
    const files = await Promise.all([send(seun, 'a.txt'), send(chidi, 'b.txt'), send(seun, 'c.txt')]);
    const answers = await Promise.all([seun, chidi, seun].map((who, i) => who.post(`/library/documents/${id}/versions`, { fileId: files[i] })));
    expect(answers.map((r) => r.status)).toEqual([204, 204, 204]);
    const d = await doc(seun, id);
    expect(d.versions.map((v: any) => v.number)).toEqual([4, 3, 2, 1]);
    expect(d.file.id).toBe(d.versions[0].file.id);
  });

  it('takes only a file that the caller sent and nobody uses yet', async () => {
    const used = (await doc(seun, await add(seun, MINE, 'Used.txt'))).file.id;
    const foreign = await send(chidi);
    for (const fileId of [used, foreign, '00000000-0000-4000-8000-000000000000']) {
      expect((await seun.post('/library/documents', { ...department, fileIds: [fileId] }).expect(400)).body.code).toBe('INVALID_FILE');
      const id = await add(seun, department, 'Target.txt');
      expect((await seun.post(`/library/documents/${id}/versions`, { fileId }).expect(400)).body.code).toBe('INVALID_FILE');
      expect((await doc(seun, id)).version).toBe(1);
    }
    // All or none.
    const before = await t.prisma.document.count();
    await seun.post('/library/documents', { ...MINE, fileIds: [await send(seun), foreign] }).expect(400);
    expect(await t.prisma.document.count()).toBe(before);
  });
});

describe('the bin', () => {
  it('hides a document at once, and gives it back whole', async () => {
    const id = await add(seun, department, 'Oops.txt');
    const { file } = await doc(seun, id);
    await seun.delete(`/library/documents/${id}`).expect(204);
    await seun.get(`/library/documents/${id}`).expect(404);
    await seun.get(`/files/${file.id}/content`).expect(404);
    expect((await seun.get('/files?search=Oops').expect(200)).body.total).toBe(0);
    const bin = async (who: Caller) => (await who.get(`/library/bin?${new URLSearchParams(department)}`).expect(200)).body.items.map((d: any) => d.id);
    expect(await bin(seun)).toContain(id);
    expect(await bin(chidi)).toContain(id);
    // Nothing is changed in the bin.
    await seun.post(`/library/documents/${id}/versions`, { fileId: await send(seun) }).expect(404);
    await seun.post(`/library/documents/${id}/restore`).expect(204);
    expect(await words(seun, file.id)).toBe('First words');
  });

  it('shows someone else’s deleted documents only to whoever looks after the place', async () => {
    const id = await add(chidi, department, 'Private matter.txt');
    await chidi.delete(`/library/documents/${id}`).expect(204);
    expect(JSON.stringify((await seun.get(`/library/bin?${new URLSearchParams(department)}`).expect(200)).body)).not.toContain('Private matter');
    await seun.post(`/library/documents/${id}/restore`).expect(404);
  });

  it('brings a document back to the top when its folder has gone', async () => {
    const at = await folder(seun, MINE, 'Short lived');
    const id = await add(seun, MINE, 'Orphan.txt', { folderId: at });
    await seun.delete(`/library/documents/${id}`).expect(204);
    await seun.delete(`/library/folders/${at}`).expect(204);
    await seun.post(`/library/documents/${id}/restore`).expect(204);
    expect((await doc(seun, id)).path).toEqual([]);
  });

  it('deletes for good after 30 days, or when whoever looks after it says so', async () => {
    const stored = async () => (await readdir(t.storage, { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).map((f) => f.name);
    const [old, fresh, now] = [await add(seun, department, 'Old.txt'), await add(seun, department, 'Fresh.txt'), await add(seun, department, 'Now.txt')];
    await seun.post(`/library/documents/${old}/versions`, { fileId: await send(seun, 'v2.txt', 'More') }).expect(204);
    const files = (await doc(seun, old)).versions.map((v: any) => v.file.id);
    await chidi.delete(`/library/documents/${now}/forever`).expect(404);
    for (const id of [old, fresh, now]) await seun.delete(`/library/documents/${id}`).expect(204);
    await seun.delete(`/library/documents/${now}/forever`).expect(403);
    await chidi.delete(`/library/documents/${now}/forever`).expect(204);
    await t.prisma.document.update({ where: { id: old }, data: { deletedAt: new Date(Date.now() - 31 * 86_400_000) } });
    expect(await t.app.get(LibraryService).emptyBin()).toBe(1);
    expect(await t.prisma.document.findMany({ where: { id: { in: [old, fresh, now] } }, select: { id: true } })).toEqual([{ id: fresh }]);
    await t.app.get(FilesService).tidy();
    const left = await stored();
    for (const id of files) expect(left).not.toContain(id);
  });
});

it('holds a file to one place in the database itself, those of HR cases included', async () => {
  const id = await add(seun, MINE, 'Single.txt');
  const { file } = await doc(seun, id);
  const task = await t.prisma.task.findFirstOrThrow();
  await expect(t.prisma.storedFile.update({ where: { id: file.id }, data: { taskId: task.id } })).rejects.toThrow(/StoredFile_one_place/);
  await expect(t.prisma.document.update({ where: { id }, data: { organisationId: eat } })).rejects.toThrow(/Document_one_place/);
  const found = await t.prisma.$queryRaw<{ rule: string }[]>`SELECT pg_get_constraintdef(oid) AS rule FROM pg_constraint WHERE conname = 'StoredFile_one_place'`;
  expect(found[0]?.rule).toContain('hrEntryId');
});
