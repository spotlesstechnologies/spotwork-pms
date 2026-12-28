import { afterAll, beforeAll, expect, it } from 'vitest';
import { createTestApp, type TestApp } from '../support/app.js';

let t: TestApp;
type Caller = Awaited<ReturnType<TestApp['as']>>;
let hr: Caller;
let organisationId: string;
beforeAll(async () => {
  t = await createTestApp();
  hr = await t.as('halima');
  organisationId = (await t.prisma.membership.findFirstOrThrow({ where: { userId: t.userId('seun'), isPrimary: true } })).organisationId;
});
afterAll(() => t.close());

const add = (tag: string, more: object = {}) => hr.post('/equipment', { organisationId, tag, name: 'Dell Latitude', kind: 'LAPTOP', serial: 'SN-1', ...more });

it('follows a laptop from one person to the next, and keeps its history', async () => {
  const { body: made } = await add('LT-001').expect(201);
  expect(made).toMatchObject({ state: 'FREE', loan: null, history: [] });
  expect((await add('lt-001').expect(409)).body.code).toBe('ALREADY_EXISTS');

  const seun = t.userId('seun');
  const given = (await hr.post(`/equipment/${made.id}/give`, { userId: seun, note: 'With charger' }).expect(200)).body;
  expect(given).toMatchObject({ state: 'GIVEN', loan: { person: { id: seun }, givenNote: 'With charger', confirmedAt: null } });
  expect((await hr.post(`/equipment/${made.id}/give`, { userId: t.userId('chidi') }).expect(409)).body.code).toBe('STILL_GIVEN');
  expect((await hr.post(`/equipment/${made.id}/retire`, { retired: true, reason: 'Sold' }).expect(409)).body.code).toBe('STILL_GIVEN');

  const me = await t.as('seun', 'WORKSPACE');
  const mine = (await me.get('/equipment/mine').expect(200)).body;
  expect(mine.items).toEqual([expect.objectContaining({ tag: 'LT-001', loanId: given.loan.id, confirmedAt: null })]);
  expect(await t.prisma.notification.count({ where: { userId: seun, link: '/equipment' } })).toBe(1);
  // Only the person who has it can say so.
  await (await t.as('amara', 'WORKSPACE')).post(`/equipment/loans/${given.loan.id}/confirm`).expect(404);
  await me.post(`/equipment/loans/${given.loan.id}/confirm`).expect(204);
  await me.post(`/equipment/loans/${given.loan.id}/confirm`).expect(204);
  expect(await t.prisma.auditLog.count({ where: { action: 'equipment.confirmed' } })).toBe(1);

  await hr.post(`/equipment/${made.id}/return`, { note: 'A scratch' }).expect(200);
  expect((await hr.post(`/equipment/${made.id}/return`, {}).expect(409)).body.code).toBe('NOT_GIVEN');
  expect((await me.get('/equipment/mine')).body.total).toBe(0);
  const next = (await hr.post(`/equipment/${made.id}/give`, { userId: t.userId('chidi') }).expect(200)).body;
  expect(next.history.map((l: any) => l.person.id)).toEqual([t.userId('chidi'), seun]);
  expect(next.history[1]).toMatchObject({ returnNote: 'A scratch', returnedTo: { id: t.userId('halima') } });
});

it('is found by number, name, serial and who has it', async () => {
  const phone = (await add('PH-7', { name: 'Samsung A15', kind: 'PHONE', serial: 'IMEI-99' }).expect(201)).body;
  const find = async (query: string) => (await hr.get(`/equipment?${query}`).expect(200)).body.items.map((e: any) => e.tag);
  expect(await find('search=imei-99')).toEqual(['PH-7']);
  expect(await find('search=okafor')).toEqual(['LT-001']);
  expect(await find(`userId=${t.userId('chidi')}`)).toEqual(['LT-001']);
  expect(await find('state=FREE')).toEqual(['PH-7']);
  expect((await hr.patch(`/equipment/${phone.id}`, { tag: 'LT-001' }).expect(409)).body.code).toBe('ALREADY_EXISTS');
  await hr.post(`/equipment/${phone.id}/retire`, { retired: true, reason: 'Broken' }).expect(200);
  expect(await find('state=RETIRED')).toEqual(['PH-7']);
  expect((await hr.post(`/equipment/${phone.id}/give`, { userId: t.userId('chidi') }).expect(409)).body.code).toBe('RETIRED');
  await hr.post(`/equipment/${phone.id}/retire`, { retired: false }).expect(200);
});

it('is kept only by those with the permission, for their own companies', async () => {
  const id = (await hr.get('/equipment?search=LT-001')).body.items[0].id;
  for (const name of ['chidi', 'seun']) await (await t.as(name)).get(`/equipment/${id}`).expect(403);
  // The same permission in another company.
  const elsewhere = await t.prisma.membership.findFirstOrThrow({ where: { isPrimary: true, organisationId: { not: organisationId }, organisation: { parentId: { not: null } }, user: { status: 'ACTIVE' } }, include: { user: { include: { profile: true } } } });
  await t.prisma.roleAssignment.deleteMany({ where: { userId: elsewhere.userId } });
  await t.prisma.roleAssignment.create({ data: { userId: elsewhere.userId, roleId: await t.roleId('hr_manager'), organisationId: elsewhere.organisationId } });
  const other = await t.as(elsewhere.user.profile!.firstName.toLowerCase());
  await other.get(`/equipment/${id}`).expect(404);
  expect((await other.get('/equipment').expect(200)).body.total).toBe(0);
  expect([400, 403]).toContain((await other.post('/equipment', { organisationId, tag: 'X-1', name: 'Mine now', kind: 'OTHER' })).status);
});

it('is on the list of what someone who leaves has to give back', async () => {
  const chidi = t.userId('chidi');
  const { id } = (await hr.post('/staff-checklists', { userId: chidi, kind: 'LEAVING', day: new Date(Date.now() + 9 * 86_400_000).toISOString().slice(0, 10) }).expect(201)).body;
  expect((await hr.get(`/staff-checklists/${id}/handover`).expect(200)).body.equipment).toEqual([expect.objectContaining({ tag: 'LT-001' })]);
});
