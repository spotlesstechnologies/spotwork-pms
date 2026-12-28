import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createTestApp, latestMailToken, type TestApp } from '../support/app.js';
import { prisma } from '../support/database.js';

let t: TestApp;
let ceo: Awaited<ReturnType<TestApp['as']>>;
beforeAll(async () => {
  t = await createTestApp();
  ceo = await t.as('adaeze');
});
afterAll(() => t.close());

const orgId = (slug: string) => t.seed.organisations.get(slug)!;
const deptId = (key: string) => t.seed.departments.get(key)!;

describe('organisation structure', () => {
  it('creates a brand under a subsidiary that company-wide roles can see at once', async () => {
    const created = await ceo
      .post('/organisations', { name: 'SpotEat Express', slug: 'spoteat-express', type: 'BRAND', parentId: orgId('spoteat') })
      .expect(201);
    expect(created.body).toMatchObject({ canManage: true, canAddChild: true, peopleCount: 0 });
    const ngozi = await t.as('ngozi');
    expect((await ngozi.get('/organisations')).body.map((o: any) => o.slug)).toContain('spoteat-express');
    await ceo
      .post('/organisations', { name: 'Copy', slug: 'spoteat-express', type: 'BRAND', parentId: orgId('spoteat') })
      .expect(409);
    await ceo.patch(`/organisations/${created.body.id}`, { archived: true }).expect(200);
  });

  it('will not archive an organisation that is still in use', async () => {
    expect((await ceo.patch(`/organisations/${orgId('spoteat')}`, { archived: true }).expect(409)).body.code).toBe('IN_USE');
  });

  it('runs a department and team through their life cycle', async () => {
    const department = await ceo
      .post('/departments', { organisationId: orgId('spotride'), name: ' Safety ', headId: t.userId('emeka') })
      .expect(201);
    expect(department.body).toMatchObject({ name: 'Safety', head: { firstName: 'Emeka' } });
    const team = await ceo.post('/teams', { departmentId: department.body.id, name: 'Incidents' }).expect(201);
    expect(team.body).toMatchObject({ organisationId: orgId('spotride'), departmentName: 'Safety' });

    await ceo.patch(`/departments/${department.body.id}`, { archived: true }).expect(409);
    await ceo.patch(`/teams/${team.body.id}`, { archived: true }).expect(200);
    await ceo.patch(`/departments/${department.body.id}`, { headId: null, archived: true }).expect(200);
    await ceo.patch(`/teams/${team.body.id}`, { archived: false }).expect(409);
    await ceo.post('/teams', { departmentId: department.body.id, name: 'Late' }).expect(400);
  });

  it('rejects a head who does not work there, and unknown or invalid fields', async () => {
    const body = { organisationId: orgId('spotride'), name: 'Legal' };
    expect((await ceo.post('/departments', { ...body, headId: t.userId('chidi') }).expect(400)).body.code).toBe('NOT_A_MEMBER');
    const invalid = await ceo.post('/departments', { ...body, name: 'x', isAdmin: true }).expect(400);
    expect(invalid.body).toMatchObject({ code: 'VALIDATION_FAILED', requestId: expect.any(String) });
    expect(invalid.body.details.join(' ')).toMatch(/isAdmin.*name/);
    await ceo.patch(`/departments/${deptId('spoteat/Engineering')}`, { name: null }).expect(400);
  });
});

describe('employee life cycle', () => {
  const email = 'nneka.life@spotwork.example';
  const password = 'granite-willow-compass-7';
  let id: string;

  it('invites someone, who sets a password and can then sign in', async () => {
    const halima = await t.as('halima');
    const res = await halima
      .post('/employees', {
        email: ` ${email.toUpperCase()} `,
        firstName: 'Nneka',
        lastName: 'Bright',
        jobTitle: 'Android Engineer',
        organisationId: orgId('spoteat'),
        departmentId: deptId('spoteat/Engineering'),
        managerId: t.userId('chidi'),
        roleId: await t.roleId('software_developer'),
      })
      .expect(201);
    id = res.body.employee.id;
    expect(res.body).toMatchObject({
      invitationSent: true,
      employee: { email, status: 'INVITED', staffNumber: expect.stringMatching(/^SPT-\d{5}$/), manager: { firstName: 'Chidi' } },
    });

    // Passed on by hand instead: a new link, which ends the emailed one, for those who manage this person only.
    const emailed = await latestMailToken(email);
    const chidi = await t.as('chidi');
    await chidi.post(`/employees/${id}/invitation/link`).expect(403);
    const { body: made, headers } = await halima.post(`/employees/${id}/invitation/link`).expect(200);
    expect(headers['cache-control']).toBe('no-store');
    expect(made.url).toMatch(/\/accept-invite#[\w-]{43}$/);
    const token = made.url.split('#')[1];
    await t.http().post('/api/v1/auth/invitations/lookup').send({ token: emailed }).expect(400);
    const log = await t.prisma.auditLog.findMany({ where: { resourceId: id } });
    expect(log.map((l) => l.action)).toContain('employee.invitation_link_made');
    expect(JSON.stringify(log)).not.toContain(token);
    const lookup = await t.http().post('/api/v1/auth/invitations/lookup').send({ token }).expect(200);
    expect(lookup.body).toEqual({ email, firstName: 'Nneka' });
    // An invitation cannot be used as a password reset.
    await t.http().post('/api/v1/auth/password/reset').send({ token, password }).expect(400);
    const accept = () => t.http().post('/api/v1/auth/invitations/accept').send({ token, password });
    const raced = await Promise.all([accept(), accept()]);
    expect(raced.map((r) => r.status).sort()).toEqual([204, 400]);
    await t.http().post('/api/v1/auth/login').send({ email, password, client: 'WORKSPACE' }).expect(200);
    await halima.post(`/employees/${id}/invitation`).expect(409);
    await halima.post(`/employees/${id}/invitation/link`).expect(409);
  });

  it('gives a link to reset a password to those who manage the person, and says so to them', async () => {
    const halima = await t.as('halima');
    const chidi = await t.as('chidi');
    const link = (who: typeof ceo, of: string) => who.post(`/employees/${of}/password/link`);
    await link(chidi, id).expect(403);
    expect((await link(halima, t.userId('adaeze')).expect(403)).body.code).toBe('OUTRANKED');
    expect((await link(halima, t.userId('halima')).expect(403)).body.code).toBe('OWN_ACCOUNT');
    // Whoever holds the link reads what they read: no work the maker may not see, and never HR cases.
    const refused = async (who: typeof ceo, of: string) => {
      expect((await who.get(`/employees/${of}`).expect(200)).body.actions).toMatchObject({ manage: true, resetPassword: false });
      expect((await link(who, of).expect(403)).body.code).toBe('CONFIDENTIAL');
    };
    await refused(ceo, t.userId('halima'));
    await refused(halima, t.userId('chidi'));
    const hr = await t.prisma.roleAssignment.create({ data: { userId: id, roleId: await t.roleId('hr_manager'), organisationId: orgId('spotless'), includeDescendants: true } });
    await refused(halima, id);
    await t.prisma.roleAssignment.delete({ where: { id: hr.id } });
    expect((await halima.get(`/employees/${id}`).expect(200)).body.actions.resetPassword).toBe(true);

    const signIn = (secret: string) => t.http().post('/api/v1/auth/login').send({ email, password: secret, client: 'WORKSPACE' });
    const reset = (token: string, secret: string) => t.http().post('/api/v1/auth/password/reset').send({ token, password: secret });
    const theirs = (await signIn(password).expect(200)).body.accessToken;
    const mine = (path: string) => t.http().get(`/api/v1${path}`).set('Authorization', `Bearer ${theirs}`);
    const { body: first } = await link(halima, id).expect(200);
    const { body: made, headers } = await link(halima, id).expect(200);
    expect(headers['cache-control']).toBe('no-store');
    expect(made.url).toMatch(/\/reset-password#[\w-]{43}$/);
    const token = made.url.split('#')[1];
    const kept = await t.prisma.userToken.findFirstOrThrow({ where: { userId: id, type: 'PASSWORD_RESET', usedAt: null } });
    expect(kept.expiresAt.getTime() - Date.now()).toBeGreaterThan(23 * 3_600_000);
    expect(kept.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(24 * 3_600_000);
    expect((await mine('/notifications').expect(200)).body.items[0]).toMatchObject({ topic: 'SECURITY', title: 'Halima Sani made a link to reset your password' });
    const log = await t.prisma.auditLog.findMany({ where: { resourceId: id, action: 'password.reset_link_made' } });
    expect(log.map((l) => l.actorId)).toEqual([t.userId('halima'), t.userId('halima')]);
    expect(JSON.stringify(log)).not.toContain(token);

    await reset(first.url.split('#')[1], 'meadow-copper-lighthouse-9').expect(400);
    await signIn(password).expect(200);
    await reset(token, 'meadow-copper-lighthouse-9').expect(204);
    await mine('/auth/me').expect(401);
    await signIn(password).expect(401);
    await reset(token, password).expect(400);
    // One made before someone was given a role does not open what the role does.
    const early = (await link(halima, id).expect(200)).body.url.split('#')[1];
    await ceo.post(`/employees/${id}/roles`, { roleId: await t.roleId('employee'), organisationId: orgId('spotcloud') }).expect(201);
    await reset(early, password).expect(400);
    // Back to what the other tests expect.
    await reset((await link(halima, id).expect(200)).body.url.split('#')[1], password).expect(204);
    await signIn(password).expect(200);
  });

  it('refuses a duplicate email and a reporting loop', async () => {
    const base = { firstName: 'A', lastName: 'B', jobTitle: 'Tester', organisationId: orgId('spoteat') };
    const roleId = await t.roleId('employee');
    expect((await ceo.post('/employees', { ...base, email, roleId }).expect(409)).body.code).toBe('EMAIL_IN_USE');
    const loop = await ceo.patch(`/employees/${t.userId('chidi')}`, { managerId: id }).expect(400);
    expect(loop.body.code).toBe('REPORTING_LOOP');
  });

  it('leaves nothing behind when an invitation is refused', async () => {
    const halima = await t.as('halima');
    await halima
      .post('/employees', {
        email: 'rollback@spotwork.example',
        firstName: 'Roll',
        lastName: 'Back',
        jobTitle: 'Tester',
        organisationId: orgId('spoteat'),
        roleId: await t.roleId('ceo'),
      })
      .expect(403);
    expect(await t.prisma.user.count({ where: { email: 'rollback@spotwork.example' } })).toBe(0);
  });

  it('moves someone, keeping exactly one primary position', async () => {
    const moved = await ceo
      .post(`/employees/${id}/memberships`, { organisationId: orgId('spotride'), isPrimary: true })
      .expect(201);
    const primary = moved.body.memberships.filter((m: any) => m.isPrimary);
    expect(primary.map((m: any) => m.organisation.name)).toEqual(['SpotRide']);
    expect(moved.body.memberships).toHaveLength(2);
    await ceo.delete(`/employees/${id}/memberships/${primary[0].id}`).expect(409);
    const old = moved.body.memberships.find((m: any) => !m.isPrimary);
    expect((await ceo.delete(`/employees/${id}/memberships/${old.id}`).expect(200)).body.memberships).toHaveLength(1);
    await ceo
      .post(`/employees/${id}/memberships`, { organisationId: orgId('spotride'), departmentId: deptId('spoteat/Engineering') })
      .expect(400);
  });

  it('ends every session when someone is suspended, and restores access afterwards', async () => {
    const theirs = (
      await t.http().post('/api/v1/auth/login').send({ email, password, client: 'WORKSPACE' }).expect(200)
    ).body.accessToken;
    const me = () => t.http().get('/api/v1/auth/me').set('Authorization', `Bearer ${theirs}`);
    await me().expect(200);
    const res = await ceo.post(`/employees/${id}/status`, { status: 'SUSPENDED', reason: 'Security review' }).expect(200);
    expect(res.body.status).toBe('SUSPENDED');
    expect((await ceo.post(`/employees/${id}/password/link`).expect(409)).body.code).toBe('NOT_ACTIVE');
    await me().expect(401);
    await t.http().post('/api/v1/auth/login').send({ email, password, client: 'WORKSPACE' }).expect(401);
    await ceo.post(`/employees/${id}/status`, { status: 'ACTIVE', reason: 'Review complete' }).expect(200);
    await t.http().post('/api/v1/auth/login').send({ email, password, client: 'WORKSPACE' }).expect(200);
  });

  it('does not activate someone who never accepted their invitation', async () => {
    const invited = await ceo
      .post('/employees', {
        email: 'pending@spotwork.example',
        firstName: 'Pending',
        lastName: 'Person',
        jobTitle: 'Tester',
        organisationId: orgId('spotcloud'),
        roleId: await t.roleId('employee'),
      })
      .expect(201);
    const pending = invited.body.employee.id;
    expect((await ceo.post(`/employees/${pending}/password/link`).expect(409)).body.code).toBe('NOT_ACTIVE');
    await ceo.post(`/employees/${pending}/status`, { status: 'SUSPENDED', reason: 'Offer paused' }).expect(200);
    expect((await ceo.post(`/employees/${pending}/status`, { status: 'ACTIVE', reason: 'Resumed' })).body.status).toBe('INVITED');
  });

  it('lets people change their own phone number and nothing more', async () => {
    const emeka = await t.as('emeka');
    expect((await emeka.patch('/employees/me', { phone: '+2348012345678' }).expect(200)).body.details.phone).toBe('+2348012345678');
    await emeka.patch('/employees/me', { jobTitle: 'CEO' }).expect(400);
  });

  it('searches across name parts and pages results', async () => {
    expect((await ceo.get('/employees?search=seun%20alabi')).body.items).toHaveLength(1);
    const page = await ceo.get('/employees?page=2&pageSize=5').expect(200);
    expect(page.body).toMatchObject({ page: 2, pageSize: 5 });
    expect(page.body.items).toHaveLength(5);
    await ceo.get('/employees?pageSize=5000').expect(400);
  });
});

describe('custom roles', () => {
  it('creates, assigns, edits and deletes a role', async () => {
    const role = await ceo
      .post('/roles', {
        name: 'Audit Reader',
        description: 'Reads the audit log',
        permissions: ['audit.read'],
        organisationId: orgId('spoteat'),
      })
      .expect(201);
    const roleId = role.body.id;
    const target = `/employees/${t.userId('kelechi')}/roles`;
    // Owned by SpotEat, so not usable in SpotRide.
    await ceo.post(target, { roleId, organisationId: orgId('spotride') }).expect(400);
    const granted = await ceo.post(target, { roleId, organisationId: orgId('spoteat') }).expect(201);
    await ceo.post(target, { roleId, organisationId: orgId('spoteat') }).expect(409);

    const kelechi = await t.as('kelechi');
    await kelechi.get('/audit-logs').expect(200);
    await ceo.patch(`/roles/${roleId}`, { permissions: [] }).expect(200);
    await kelechi.get('/audit-logs').expect(403);

    await ceo.delete(`/roles/${roleId}`).expect(409);
    const grant = granted.body.details.roles.find((r: any) => r.role.id === roleId);
    await ceo.delete(`${target}/${grant.id}`).expect(200);
    await ceo.delete(`/roles/${roleId}`).expect(204);
  });

  it('protects built-in roles', async () => {
    const res = await ceo.patch(`/roles/${await t.roleId('employee')}`, { permissions: [] }).expect(403);
    expect(res.body.code).toBe('SYSTEM_ROLE');
  });
});

describe('audit and security', () => {
  it('records who did what, and pages without gaps or repeats', async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const { body }: any = await ceo.get(`/audit-logs?limit=3${cursor ? `&cursor=${cursor}` : ''}`).expect(200);
      seen.push(...body.items.map((i: any) => i.id));
      cursor = body.nextCursor;
    } while (cursor);
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen).toHaveLength(await t.prisma.auditLog.count());

    const granted = await ceo.get('/audit-logs?action=role.granted&limit=1').expect(200);
    expect(granted.body.items[0]).toMatchObject({ actorEmail: 'adaeze@spotwork.example', organisationName: 'SpotEat' });
  });

  it("records when someone opens another person's employment details", async () => {
    const chidi = await t.as('chidi');
    const res = await chidi.get(`/employees/${t.userId('zainab')}`).expect(200);
    expect(res.body.details.roles).toHaveLength(1);
    const where = { action: 'employee.details_viewed', actorId: t.userId('chidi'), resourceId: t.userId('zainab') };
    expect(await t.prisma.auditLog.count({ where })).toBe(1);
  });

  it('never stores secrets in the audit log', async () => {
    const all = JSON.stringify(await t.prisma.auditLog.findMany());
    expect(all).not.toMatch(/granite-willow|argon2|passwordHash/);
  });

  it("ends another person's sessions", async () => {
    const zainab = await t.as('zainab');
    const listed = await ceo.get('/security/sessions?limit=100').expect(200);
    expect(listed.body.items.some((s: any) => s.userId === t.userId('zainab'))).toBe(true);
    expect(JSON.stringify(listed.body)).not.toMatch(/tokenHash/i);
    await ceo.delete(`/employees/${t.userId('zainab')}/sessions`).expect(204);
    await zainab.get('/auth/me').expect(401);
  });

  it('reports system health', async () => {
    await t.http().get('/api/v1/health/live').expect(200, { status: 'ok' });
    await t.http().get('/api/v1/health/ready').expect(200, { status: 'ok' });
    const status = await ceo.get('/system/status').expect(200);
    expect(status.body).toMatchObject({ mailConfigured: false, latestMigration: expect.any(String) });
  });
});

describe('database rules', () => {
  const rejects = (sql: string) => expect(t.prisma.$executeRawUnsafe(sql)).rejects.toThrow();

  it('matches schema.prisma, so the next generated migration contains no surprises', () => {
    const diff = ['migrate', 'diff', '--from-config-datasource', '--to-schema', 'prisma/schema.prisma', '--script'];
    expect(prisma(diff, inject('templateUrl')).trim()).toBe('-- This is an empty migration.');
  });

  it('treats an absent department as equal when looking for duplicate positions', async () => {
    const data = { userId: t.userId('emeka'), organisationId: orgId('spot-os') };
    await t.prisma.membership.create({ data });
    await expect(t.prisma.membership.create({ data })).rejects.toThrow();
  });

  it('will not change or delete audit records', async () => {
    await rejects(`UPDATE "AuditLog" SET "action" = 'x'`);
    await rejects(`DELETE FROM "AuditLog"`);
    await rejects(`TRUNCATE "AuditLog"`);
  });

  it('will not place a person in a department of another organisation', async () => {
    await expect(
      t.prisma.membership.create({
        data: { userId: t.userId('emeka'), organisationId: orgId('spotride'), departmentId: deptId('spoteat/Engineering') },
      }),
    ).rejects.toThrow();
  });

  it('will not allow a second primary position or a duplicate grant', async () => {
    await expect(
      t.prisma.membership.create({ data: { userId: t.userId('emeka'), organisationId: orgId('spotcloud'), isPrimary: true } }),
    ).rejects.toThrow();
    const grant = await t.prisma.roleAssignment.findFirstOrThrow({ where: { userId: t.userId('emeka') } });
    const { userId, roleId, organisationId } = grant;
    await expect(t.prisma.roleAssignment.create({ data: { userId, roleId, organisationId } })).rejects.toThrow();
  });
});
