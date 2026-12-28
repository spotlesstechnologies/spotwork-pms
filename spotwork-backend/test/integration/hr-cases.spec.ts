import { afterAll, beforeAll, expect, it } from 'vitest';
import { RemindersService } from '../../src/notifications/reminders.service.js';
import { createTestApp, type TestApp } from '../support/app.js';

let t: TestApp;
type Caller = Awaited<ReturnType<TestApp['as']>>;
let hr: Caller;
let seun: Caller;
/** A second person in HR for the whole group. */
let second: Caller;
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
beforeAll(async () => {
  t = await createTestApp();
  const { roleId, organisationId, includeDescendants } = await t.prisma.roleAssignment.findFirstOrThrow({ where: { userId: t.userId('halima'), role: { key: 'hr_manager' } } });
  await t.prisma.roleAssignment.create({ data: { userId: t.userId('folake'), roleId, organisationId, includeDescendants } });
  hr = await t.as('halima');
  second = await t.as('folake');
  seun = await t.as('seun', 'WORKSPACE');
});
afterAll(() => t.close());

const open = (more: object = {}) => hr.post('/hr-cases', { userId: t.userId('seun'), kind: 'CONDUCT', title: 'Late three times', text: 'Spoke to the manager first.', ...more });

it('keeps what HR writes from the person until it is shared', async () => {
  const { id } = (await open().expect(201)).body;
  expect((await seun.get('/hr-cases/mine').expect(200)).body).toEqual({ items: [], total: 0, hiddenSince: null });
  await seun.get(`/hr-cases/mine/${id}`).expect(404);
  await hr.post(`/hr-cases/${id}/entries`, { text: 'Can we talk on Monday?', shared: true }).expect(204);

  const mine = (await seun.get(`/hr-cases/mine/${id}`).expect(200)).body;
  expect(mine).toMatchObject({ title: '', open: true, entries: [{ text: 'Can we talk on Monday?' }] });
  expect(JSON.stringify(mine)).not.toMatch(/Late three|CONDUCT|Spoke to/);
  const [notice] = await t.prisma.notification.findMany({ where: { link: `/hr-cases/${id}`, userId: t.userId('seun') } });
  expect(notice).toMatchObject({ title: 'HR wrote to you', detail: '' });

  await seun.post(`/hr-cases/mine/${id}/entries`, { text: 'Yes, at ten.' }).expect(204);
  const whole = (await hr.get(`/hr-cases/${id}`).expect(200)).body;
  expect(whole.entries.map((e: any) => e.shared)).toEqual([false, true, false]);
  expect(whole.about.id).toBe(t.userId('seun'));
  // Their own permission does not reach it, only the page for their own cases.
  await seun.get(`/hr-cases/${id}`).expect(403);
});

it('is closed to the CEO, administrators, operations and line managers', async () => {
  const { id } = await t.prisma.hrCase.findFirstOrThrow();
  for (const name of ['adaeze', 'tunde', 'ngozi', 'chidi', 'amara']) {
    const who = await t.as(name);
    await who.get('/hr-cases').expect(403);
    await who.get(`/hr-cases/${id}`).expect(403);
    await who.get(`/hr-cases/mine/${id}`).expect(404);
    await who.post(`/hr-cases/${id}/entries`, { text: 'x', shared: false }).expect(403);
  }
});

it('leaves no name and no word of it in the audit log', async () => {
  const rows = await t.prisma.auditLog.findMany({ where: { resourceType: 'hr_case' } });
  expect(rows.map((r) => r.action)).toEqual(expect.arrayContaining(['hr_case.created', 'hr_case.shared', 'hr_case.read']));
  const said = JSON.stringify(rows.map((r) => r.metadata));
  expect(said).not.toMatch(/seun|alabi|late|monday/i);
  expect(said).not.toContain(t.userId('seun'));
  // What the person did there is nobody else's business.
  expect(rows.some((r) => r.actorId === t.userId('seun'))).toBe(false);
  const { id } = await t.prisma.hrCase.findFirstOrThrow();
  await hr.get(`/hr-cases/${id}`).expect(200);
  expect(await t.prisma.auditLog.count({ where: { action: 'hr_case.read', resourceId: id } })).toBe(1);
});

it('can be raised by anyone, with all of HR or with one person', async () => {
  const readers = (await seun.get('/hr-cases/mine/readers').expect(200)).body.items.map((p: any) => p.id);
  expect(readers.sort()).toEqual([t.userId('halima'), t.userId('folake')].sort());
  const all = (await seun.post('/hr-cases/mine', { title: 'My contract', text: 'The hours are wrong.' }).expect(201)).body.id;
  await second.get(`/hr-cases/${all}`).expect(200);

  const one = (await seun.post('/hr-cases/mine', { title: 'About Halima', text: 'In confidence.', readerId: t.userId('folake') }).expect(201)).body.id;
  await second.get(`/hr-cases/${one}`).expect(200);
  await hr.get(`/hr-cases/${one}`).expect(404);
  expect((await hr.get('/hr-cases?search=halima')).body.total).toBe(0);
  expect(await t.prisma.notification.count({ where: { link: `/hr-cases/${one}`, userId: t.userId('halima') } })).toBe(0);
  await hr.post(`/hr-cases/${one}/entries`, { text: 'x', shared: false }).expect(404);
  expect((await seun.post('/hr-cases/mine', { title: 'To my manager', text: 'x', readerId: t.userId('chidi') }).expect(400)).body.code).toBe('INVALID_PERSON');
  expect((await seun.get(`/hr-cases/mine/${one}`)).body.title).toBe('About Halima');

  // When that person leaves HR it does not open to the others: it may be about one of them. Its author chooses again.
  await t.prisma.roleAssignment.updateMany({ where: { userId: t.userId('folake'), role: { key: 'hr_manager' } }, data: { expiresAt: new Date(Date.now() - 1000) } });
  await hr.get(`/hr-cases/${one}`).expect(404);
  expect((await seun.get(`/hr-cases/mine/${one}`)).body.needsReader).toBe(true);
  expect((await seun.post(`/hr-cases/mine/${one}/entries`, { text: 'Hello?' }).expect(409)).body.code).toBe('READER_GONE');
  await (await t.as('amara', 'WORKSPACE')).post(`/hr-cases/mine/${one}/reader`, {}).expect(404);
  expect((await seun.post(`/hr-cases/mine/${one}/reader`, { readerId: t.userId('folake') }).expect(400)).body.code).toBe('INVALID_PERSON');
  await t.prisma.roleAssignment.updateMany({ where: { userId: t.userId('folake'), role: { key: 'hr_manager' } }, data: { expiresAt: null } });
  await hr.get(`/hr-cases/${one}`).expect(404);
  expect((await seun.post(`/hr-cases/mine/${one}/reader`, {}).expect(409)).body.code).toBe('HAS_READER');
});

it('is never open to someone in HR when it is about them', async () => {
  const { id } = (await second.post('/hr-cases', { userId: t.userId('halima'), kind: 'PAY', title: 'New contract', text: 'Draft' }).expect(201)).body;
  await hr.get(`/hr-cases/${id}`).expect(404);
  expect((await hr.get('/hr-cases?pageSize=100')).body.items.map((c: any) => c.id)).not.toContain(id);
  expect((await hr.post('/hr-cases', { userId: t.userId('halima'), kind: 'PAY', title: 'My own', text: 'x' }).expect(400)).body.code).toBe('INVALID_PERSON');
  expect((await second.get(`/hr-cases/${id}`)).body.possibleHandlers.map((p: any) => p.id)).toEqual([t.userId('folake')]);
  expect((await second.patch(`/hr-cases/${id}`, { handlerIds: [t.userId('halima')] }).expect(400)).body.code).toBe('INVALID_PERSON');
  expect((await second.patch(`/hr-cases/${id}`, { onlyNamed: true, handlerIds: [] }).expect(400)).body.code).toBe('HANDLER_NEEDED');
});

it('opens to the rest of HR only once both the reader and the author are gone', async () => {
  const { id, number } = await t.prisma.hrCase.findUniqueOrThrow({
    where: { id: (await seun.post('/hr-cases/mine', { title: 'For one person', text: 'In confidence.', readerId: t.userId('folake') }).expect(201)).body.id },
  });
  const reader = (expiresAt: Date | null) => t.prisma.roleAssignment.updateMany({ where: { userId: t.userId('folake'), role: { key: 'hr_manager' } }, data: { expiresAt } });
  const author = (status: 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED') => t.prisma.user.update({ where: { id: t.userId('seun') }, data: { status } });
  // Whom the reminder of the morning goes to, and what it says.
  const reminded = async () => (await t.app.get(RemindersService)['lostReaders']()).find((r) => r.link === `/hr-cases/${id}`);

  await author('DEACTIVATED');
  await hr.get(`/hr-cases/${id}`).expect(404);
  expect(await reminded()).toBeUndefined();

  await reader(new Date(Date.now() - 1000));
  await author('SUSPENDED');
  await hr.get(`/hr-cases/${id}`).expect(404);
  expect((await reminded())?.to).toEqual([t.userId('seun')]);

  await author('DEACTIVATED');
  expect(await reminded()).toMatchObject({ to: [t.userId('halima')], title: `HR case #${number} needs someone to handle it` });
  await hr.get(`/hr-cases/${id}`).expect(200);
  expect(await t.prisma.auditLog.count({ where: { action: 'hr_case.read', resourceId: id, actorId: t.userId('halima') } })).toBe(1);
  await (await t.as('adaeze')).get(`/hr-cases/${id}`).expect(403);
  // It can be brought to an end like any other.
  await hr.post(`/hr-cases/${id}/close`, { outcome: 'Looked into', keepUntil: day(30) }).expect(204);
  await t.prisma.hrCase.update({ where: { id }, data: { keepUntil: new Date(day(-2)) } });
  await hr.delete(`/hr-cases/${id}`).expect(204);

  await author('ACTIVE');
  await reader(null);
});

it('is not lost when HR kept it to someone who can no longer open it', async () => {
  const { id } = (await open({ title: 'Kept close', onlyNamed: true }).expect(201)).body;
  await second.get(`/hr-cases/${id}`).expect(404);
  // Halima still works in HR, but for another company.
  const grant = await t.prisma.roleAssignment.findFirstOrThrow({ where: { userId: t.userId('halima'), role: { key: 'hr_manager' } } });
  const seat = await t.prisma.membership.findFirstOrThrow({ where: { userId: t.userId('seun'), isPrimary: true } });
  const elsewhere = await t.prisma.organisation.findFirstOrThrow({ where: { id: { not: seat.organisationId }, parentId: { not: null } } });
  await t.prisma.roleAssignment.update({ where: { id: grant.id }, data: { organisationId: elsewhere.id, includeDescendants: false } });
  await hr.get(`/hr-cases/${id}`).expect(404);
  await second.get(`/hr-cases/${id}`).expect(200);
  await t.prisma.roleAssignment.update({ where: { id: grant.id }, data: { organisationId: grant.organisationId, includeDescendants: grant.includeDescendants } });
  await second.get(`/hr-cases/${id}`).expect(404);
});

it('stays inside the companies someone looks after', async () => {
  const seat = await t.prisma.membership.findFirstOrThrow({ where: { userId: t.userId('seun'), isPrimary: true } });
  const elsewhere = await t.prisma.organisation.findFirstOrThrow({ where: { id: { not: seat.organisationId }, parentId: { not: null } } });
  await t.prisma.roleAssignment.deleteMany({ where: { userId: t.userId('zainab') } });
  await t.prisma.roleAssignment.create({ data: { userId: t.userId('zainab'), roleId: await t.roleId('hr_manager'), organisationId: elsewhere.id } });
  const other = await t.as('zainab');
  expect((await other.get('/hr-cases').expect(200)).body.items.filter((c: any) => c.about.id === t.userId('seun'))).toEqual([]);
  expect((await other.post('/hr-cases', { userId: t.userId('seun'), kind: 'PAY', title: 'Not mine', text: 'x' }).expect(400)).body.code).toBe('INVALID_PERSON');
});

it('lets files be opened only by those who can read the entry', async () => {
  const { id } = (await open({ title: 'With files' }).expect(201)).body;
  const upload = async (name: string) => (await hr.upload(name, 'words in it').expect(201)).body.id as string;
  const [secret, letter] = [await upload('minutes.txt'), await upload('letter.txt')];
  await hr.post(`/hr-cases/${id}/entries`, { text: 'Minutes', shared: false, fileIds: [secret] }).expect(204);
  await hr.post(`/hr-cases/${id}/entries`, { text: 'Your letter', shared: true, fileIds: [letter] }).expect(204);
  await seun.get(`/files/${letter}/content`).expect(200);
  await seun.get(`/files/${secret}/content`).expect(404);
  await (await t.as('adaeze')).get(`/files/${letter}/content`).expect(404);
  await second.get(`/files/${secret}/content`).expect(200);
  // Not even its handlers find them among the documents.
  expect((await hr.get('/files?pageSize=100')).body.items.filter((f: any) => [secret, letter].includes(f.id))).toEqual([]);

  expect((await hr.delete(`/hr-cases/${id}`).expect(409)).body.code).toBe('STILL_KEPT');
  await hr.post(`/hr-cases/${id}/close`, { outcome: 'Settled', keepUntil: day(-3) }).expect(400);
  await hr.post(`/hr-cases/${id}/close`, { outcome: 'Settled', keepUntil: day(30) }).expect(204);
  expect((await seun.post(`/hr-cases/mine/${id}/entries`, { text: 'One more thing' }).expect(409)).body.code).toBe('CASE_CLOSED');
  expect((await hr.delete(`/hr-cases/${id}`).expect(409)).body.code).toBe('STILL_KEPT');
  await t.prisma.hrCase.update({ where: { id }, data: { keepUntil: new Date(day(-2)) } });
  expect((await hr.get('/hr-cases?state=EXPIRED')).body.items.map((c: any) => c.id)).toEqual([id]);
  await hr.delete(`/hr-cases/${id}`).expect(204);
  await hr.get(`/files/${secret}/content`).expect(404);
  expect(await t.prisma.storedFile.findUniqueOrThrow({ where: { id: secret } })).toMatchObject({ hrEntryId: null, uploadedById: null });
  expect(await t.prisma.hrCaseEntry.count({ where: { caseId: id } })).toBe(0);
});
