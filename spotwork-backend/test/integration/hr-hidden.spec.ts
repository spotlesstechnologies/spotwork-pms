import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { DEV_PASSWORD } from '../../src/cli/dev-data.js';
import { DeliveryService } from '../../src/notifications/delivery.service.js';
import { PushService } from '../../src/notifications/push.service.js';
import { RemindersService } from '../../src/notifications/reminders.service.js';
import { createTestApp, devEmail, latestMailToken, type TestApp } from '../support/app.js';

let t: TestApp;
type Caller = Awaited<ReturnType<TestApp['as']>>;
/** In HR, and the one the letter is about. */
let halima: Caller;
let folake: Caller;
let letter: string;
let file: string;
const THEIRS = 'copper-meadow-signal-88';
const LATER = 'marble-orchard-thimble-31';

beforeAll(async () => {
  t = await createTestApp();
  const { roleId, organisationId, includeDescendants } = await t.prisma.roleAssignment.findFirstOrThrow({ where: { userId: t.userId('halima'), role: { key: 'hr_manager' } } });
  await t.prisma.roleAssignment.create({ data: { userId: t.userId('folake'), roleId, organisationId, includeDescendants } });
  halima = await t.as('halima');
  folake = await t.as('folake');
  const seun = await t.as('seun', 'WORKSPACE');
  file = (await seun.upload('about-halima.txt', 'What happened on Friday').expect(201)).body.id;
  letter = (await seun.post('/hr-cases/mine', { title: 'About Halima', text: 'In confidence.', readerId: t.userId('folake'), fileIds: [file] }).expect(201)).body.id;
  await folake.post(`/hr-cases/${letter}/entries`, { text: 'Thank you for telling me.', shared: true }).expect(204);
});
afterAll(() => t.close());

/** Halima makes a link for Seun and opens it. */
async function useLink(password: string) {
  const { url } = (await halima.post(`/employees/${t.userId('seun')}/password/link`).expect((r) => expect(r.status).toBeLessThan(300))).body;
  await t.http().post('/api/v1/auth/password/reset').send({ token: url.split('#')[1], password }).expect(204);
}
const signIn = (password: string) => t.http().post('/api/v1/auth/login').send({ email: devEmail('seun'), password, client: 'WORKSPACE' });
const asSeun = () => t.as('seun', 'WORKSPACE');
const earlier = async (password: string) => (await asSeun()).post('/auth/password/earlier', { password });
const visible = async () => (await (await asSeun()).get('/hr-cases/mine').expect(200)).body.items.map((c: any) => c.id);
const lock = () => t.prisma.user.findUniqueOrThrow({ where: { id: t.userId('seun') }, select: { earlierPasswordHash: true, hrHiddenSince: true } });

it('shows everything while nobody else made a link', async () => {
  const seun = await asSeun();
  expect((await seun.get('/hr-cases/mine').expect(200)).body).toMatchObject({ total: 1, hiddenSince: null });
  await seun.get(`/files/${file}/content`).expect(200);
  expect((await seun.get('/notifications').expect(200)).body.items.some((n: any) => n.link === `/hr-cases/${letter}`)).toBe(true);
  await seun.post('/auth/password/earlier', { password: 'anything at all' }).expect(204);
});

it('hides letters, files, notifications and the download from whoever used the link', async () => {
  await useLink(THEIRS);
  await signIn(THEIRS).expect(200);
  const seun = await asSeun();
  const { body } = await seun.get('/hr-cases/mine').expect(200);
  expect(body).toEqual({ items: [], total: 0, hiddenSince: expect.any(String) });
  await seun.get(`/hr-cases/mine/${letter}`).expect(404);
  await seun.post(`/hr-cases/mine/${letter}/entries`, { text: 'Let me in' }).expect(404);
  await seun.post(`/hr-cases/mine/${letter}/reader`, {}).expect(404);
  await seun.get(`/files/${file}/content`).expect(404);
  // An answer that comes meanwhile is as quiet as the older ones.
  await folake.post(`/hr-cases/${letter}/entries`, { text: 'Shall we speak?', shared: true }).expect(204);
  const notices = (await seun.get('/notifications').expect(200)).body;
  expect(notices.items.some((n: any) => n.link.startsWith('/hr-cases/'))).toBe(false);
  const { sections } = (await seun.post('/auth/my-data', { password: THEIRS }).expect(200)).body;
  expect(sections.find((s: any) => s.name === 'Between me and HR').rows).toEqual([]);
  expect(JSON.stringify(sections)).not.toMatch(/about-halima|In confidence|Thank you for telling/);
});

it('keeps HR reading and answering, and lets the person write anew', async () => {
  await folake.get(`/hr-cases/${letter}`).expect(200);
  await folake.get(`/files/${file}/content`).expect(200);
  await halima.get(`/hr-cases/${letter}`).expect(404);
  const seun = await asSeun();
  const { id } = (await seun.post('/hr-cases/mine', { title: 'My shifts', text: 'A new matter.' }).expect(201)).body;
  expect(await visible()).toEqual([id]);
  await seun.get(`/hr-cases/mine/${id}`).expect(200);
  await t.prisma.hrCase.delete({ where: { id } });
});

it('sends nothing about it to a browser, nor lists it once HR has deleted the case', async () => {
  const seun = await asSeun();
  await seun.post('/notifications/devices', { endpoint: 'http://127.0.0.1:9/seun', p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' }).expect(204);
  const sent = vi.spyOn(t.app.get(PushService), 'send').mockResolvedValue(true);
  const push = async () => {
    sent.mockClear();
    await t.prisma.$executeRaw`UPDATE "Notification" SET "pushAt" = "pushAt" - interval '2 hours'`;
    await t.app.get(DeliveryService).run();
    return JSON.stringify(sent.mock.calls.map(([, message]) => message));
  };
  await push();
  await folake.post(`/hr-cases/${letter}/entries`, { text: 'Are you well?', shared: true }).expect(204);
  expect(await push()).toBe('[]');
  // One begun since is told as always.
  const { id } = (await folake.post('/hr-cases', { userId: t.userId('seun'), kind: 'OTHER', title: 'New matter', text: 'Hello.' }).expect(201)).body;
  await folake.post(`/hr-cases/${id}/entries`, { text: 'Can we talk?', shared: true }).expect(204);
  expect(await push()).toContain(`/hr-cases/${id}`);
  const links = async () => (await seun.get('/notifications').expect(200)).body.items.map((n: any) => n.link).filter((l: string) => l.startsWith('/hr-cases/'));
  expect(new Set(await links())).toEqual(new Set([`/hr-cases/${id}`]));
  await t.prisma.hrCase.delete({ where: { id } });
  expect(await links()).toEqual([]);
  sent.mockRestore();
});

it('does not remind them of a letter that is hidden', async () => {
  const roles = (expiresAt: Date | null) => t.prisma.roleAssignment.updateMany({ where: { userId: t.userId('folake'), role: { key: 'hr_manager' } }, data: { expiresAt } });
  const reminded = async () => (await t.app.get(RemindersService)['lostReaders']()).some((r) => r.link === `/hr-cases/${letter}`);
  const { hrHiddenSince } = await lock();
  const set = (at: Date | null) => t.prisma.user.update({ where: { id: t.userId('seun') }, data: { hrHiddenSince: at } });
  await roles(new Date(Date.now() - 1000));
  expect(await reminded()).toBe(false);
  await set(null);
  expect(await reminded()).toBe(true);
  await set(hrHiddenSince);
  await roles(null);
});

it('is not lifted by a second link, by Settings or by either password chosen with a link', async () => {
  const first = await lock();
  await useLink(LATER);
  const second = await lock();
  expect(second.earlierPasswordHash).toBe(first.earlierPasswordHash);
  expect(second.hrHiddenSince!.getTime()).toBeGreaterThan(first.hrHiddenSince!.getTime());
  const { accessToken } = (await signIn(LATER).expect(200)).body;
  await t.http().post('/api/v1/auth/password/change').set('Authorization', `Bearer ${accessToken}`).send({ currentPassword: LATER, newPassword: THEIRS }).expect((r) => expect(r.status).toBeLessThan(300));
  for (const known of [THEIRS, LATER]) expect((await earlier(known)).body.code).toBe('WRONG_PASSWORD');
  expect(await visible()).toEqual([]);
});

it('counts wrong tries, whether or not they sign in between, even many at once', async () => {
  await signIn(THEIRS).expect(200);
  const codes = (await Promise.all(Array.from({ length: 6 }, (_, n) => earlier(`wrong guess number ${n}`)))).map((r) => r.body.code);
  expect(codes.filter((c) => c === 'WRONG_PASSWORD')).toHaveLength(3);
  expect(codes.filter((c) => c === 'TOO_MANY_TRIES')).toHaveLength(3);
  await signIn(THEIRS).expect(200);
  expect((await earlier(DEV_PASSWORD)).body.code).toBe('TOO_MANY_TRIES');
  expect(await visible()).toEqual([]);
});

it('opens again with the password from before the first link', async () => {
  await t.prisma.auditLog.count({ where: { action: 'password.earlier_failed', resourceId: t.userId('seun') } }).then((n) => expect(n).toBe(5));
  // A quarter of an hour later. The audit log itself cannot be changed.
  const { AuthService } = await import('../../src/identity/auth.service.js');
  const real = Date.now;
  const other = await asSeun();
  const mine = await asSeun();
  const { id: sessionId } = await t.prisma.session.findFirstOrThrow({ where: { userId: t.userId('seun') }, orderBy: { createdAt: 'desc' } });
  Date.now = () => real() + 16 * 60_000;
  try {
    await t.app.get(AuthService).confirmEarlier({ userId: t.userId('seun'), sessionId } as never, DEV_PASSWORD);
  } finally {
    Date.now = real;
  }
  expect(await visible()).toEqual([letter]);
  expect(await lock()).toEqual({ earlierPasswordHash: null, hrHiddenSince: null });
  // Whoever knows the password chosen with the link is out, also where they were signed in.
  await signIn(THEIRS).expect(401);
  await signIn(DEV_PASSWORD).expect(200);
  await other.get('/hr-cases/mine').expect(401);
  await mine.get(`/files/${file}/content`).expect(200);
});

it('opens again with a link sent to their own email, and not with one that was replaced', async () => {
  await useLink(LATER);
  expect(await visible()).toEqual([]);
  await t.http().post('/api/v1/auth/password/forgot').send({ email: devEmail('seun') }).expect((r) => expect(r.status).toBeLessThan(300));
  const token = await latestMailToken(devEmail('seun'));
  await t.http().post('/api/v1/auth/password/reset').send({ token, password: 'granite-willow-compass-57' }).expect(204);
  expect(await visible()).toEqual([letter]);
  expect(await lock()).toEqual({ earlierPasswordHash: null, hrHiddenSince: null });
});

it('tells the one who made the link nothing', async () => {
  const { body } = await halima.get(`/employees/${t.userId('seun')}`).expect(200);
  expect(JSON.stringify(body)).not.toMatch(/hrHidden|earlierPassword|hiddenSince/);
});
