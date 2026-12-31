import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildOpenApi } from '../../src/app.setup.js';
import { createTestApp, type TestApp } from '../support/app.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(() => t.close());

const PUBLIC = new Set([
  'post /api/v1/auth/login',
  'post /api/v1/auth/refresh',
  'post /api/v1/auth/logout',
  'post /api/v1/auth/password/forgot',
  'post /api/v1/auth/password/reset',
  'post /api/v1/auth/invitations/lookup',
  'post /api/v1/auth/invitations/accept',
  'get /api/v1/health/live',
  'get /api/v1/health/ready',
  // With a key of their own, and hidden without it: operations.spec.ts.
  'get /api/v1/health/checks',
  'get /api/v1/health/metrics',
]);
/** Signed in, but holding no permission at all. */
const OWN_ACCOUNT = [/^get \/api\/v1\/library\/places$/, /^get \/api\/v1\/hr-cases\/mine\/readers$/, /^\w+ \/api\/v1\/integrations\/(keys(\/|$)|calendar$)/, /^get \/api\/v1\/ai\/status$/, /^post \/api\/v1\/notes$/, /^\w+ \/api\/v1\/auth\//, /^patch \/api\/v1\/employees\/me$/, /^get \/api\/v1\/employees\/\{id\}$/, /^get \/api\/v1\/daily-reports\/(mine|draft)$/, /^\w+ \/api\/v1\/chat\/settings\/mine$/, /^\w+ \/api\/v1\/notifications/, /^get \/api\/v1\/calls\/(setup|current)$/, /^get \/api\/v1\/files\/limits$/, /^\w+ \/api\/v1\/home\/layout$/, /^get \/api\/v1\/requests\/(counts|types|delegations)$/, /^get \/api\/v1\/(leave|attendance)\/mine$/, /^get \/api\/v1\/timesheets\/week$/, /^post \/api\/v1\/attendance\/clock-(in|out)$/, /^get \/api\/v1\/workforce\/setup$/, /^get \/api\/v1\/objectives\/places$/, /^get \/api\/v1\/(knowledge|whiteboards)\/templates$/];
/** Open to project members and line managers, who may hold no role. Others learn nothing; see projects.spec.ts and reports.spec.ts. */
const BY_MEMBERSHIP = [/^\w+ \/api\/v1\/hr-cases\/mine/, /^\w+ \/api\/v1\/shifts/, /^\w+ \/api\/v1\/library/, /^get \/api\/v1\/equipment\/mine$/, /^post \/api\/v1\/equipment\/loans/, /^get \/api\/v1\/staff-checklists\/mine$/, /^patch \/api\/v1\/staff-checklists\/steps/, /^\w+ \/api\/v1\/staff-checklists\/\{\w+\}\/handover$/, /^\w+ \/api\/v1\/automations/, /^(get|post) \/api\/v1\/integrations\/repositories$/, /^\w+ \/api\/v1\/integrations\/repositories\/\{/, /^get \/api\/v1\/integrations\/tasks/, /^\w+ \/api\/v1\/ai\/(conversations|messages|proposals)/, /^get \/api\/v1\/projects(\/(timeline|sprints|workload))?$/, /^\w+ \/api\/v1\/projects\/\{/, /^\w+ \/api\/v1\/tasks/, /^get \/api\/v1\/(calendar|risks)$/, /^\w+ \/api\/v1\/(chat|calls)/, /^\w+ \/api\/v1\/files/, /^\w+ \/api\/v1\/events/, /^\w+ \/api\/v1\/daily-reports/, /^\w+ \/api\/v1\/requests/, /^\w+ \/api\/v1\/(objectives|kpis|performance|knowledge|notes|whiteboards)/, /^get \/api\/v1\/forms(\/\{id\}(\/(responses|results|export))?)?$/, /^(patch|delete) \/api\/v1\/forms\/\{id\}$/, /^post \/api\/v1\/forms\/\{id\}\/(state|responses)$/, /^get \/api\/v1\/(leave\/(away|people)|(attendance|timesheets)\/team)$/, /^(post|patch) \/api\/v1\/leave(\/\{id\}(\/cancel)?)?$/, /^\w+ \/api\/v1\/timesheets\/(entries|send)/, /^post \/api\/v1\/attendance\/corrections$/];

const routes = () =>
  Object.entries(buildOpenApi(t.app).paths).flatMap(([path, methods]) =>
    Object.keys(methods).map((method) => ({ method: method as 'get', path, key: `${method} ${path}` })),
  );
const concrete = (path: string) => path.replace(/\{\w+\}/g, '00000000-0000-4000-8000-000000000000').replace('/api/v1', '');

describe('every route', () => {
  it('needs a session unless deliberately public', async () => {
    const all = routes();
    expect(all.length).toBeGreaterThan(40);
    for (const { method, path, key } of all) {
      if (PUBLIC.has(key)) continue;
      const res = await t.http()[method](`/api/v1${concrete(path)}`);
      expect(res.status, key).toBe(401);
    }
  });

  it('refuses someone with no permissions unless it only concerns their own account', async () => {
    await t.prisma.roleAssignment.deleteMany({ where: { userId: t.userId('emeka') } });
    await t.prisma.projectMember.deleteMany({ where: { userId: t.userId('emeka') } });
    await t.prisma.channelMember.deleteMany({ where: { userId: t.userId('emeka') } });
    const nobody = await t.as('emeka');
    for (const { method, path, key } of routes()) {
      if (PUBLIC.has(key) || OWN_ACCOUNT.some((p) => p.test(key))) continue;
      const res = await nobody[method](concrete(path));
      if (BY_MEMBERSHIP.some((p) => p.test(key))) {
        if (res.status === 200) expect(res.body, key).toMatchObject({ items: [], total: 0 });
        // 400: the empty body was refused before anything was looked up.
        else expect([400, 404], key).toContain(res.status);
        continue;
      }
      expect(res.status, key).toBe(403);
    }
  });
});

describe('organisation isolation', () => {
  it('shows staff only their own organisation', async () => {
    const kelechi = await t.as('kelechi');
    const [orgs, departments, teams, people] = await Promise.all([
      kelechi.get('/organisations'),
      kelechi.get('/departments'),
      kelechi.get('/teams'),
      kelechi.get('/employees?pageSize=100'),
    ]);
    expect(orgs.body.map((o: any) => o.slug)).toEqual(['spoteat']);
    expect(new Set(departments.body.map((d: any) => d.organisationName))).toEqual(new Set(['SpotEat']));
    expect(new Set(teams.body.map((d: any) => d.organisationName))).toEqual(new Set(['SpotEat']));
    expect(people.body.items.map((p: any) => p.firstName).sort()).toEqual([
      'Amara', 'Chidi', 'Grace', 'Kelechi', 'Seun', 'Zainab',
    ]);
    expect(people.body.total).toBe(6);
  });

  it('does not reveal that a colleague also works elsewhere', async () => {
    const kelechi = await t.as('kelechi');
    const seun = await kelechi.get(`/employees/${t.userId('seun')}`);
    expect(seun.body.memberships.map((m: any) => m.organisation.name)).toEqual(['SpotEat']);
    expect(seun.body).toMatchObject({ details: null, status: null, actions: { manage: false } });
  });

  it('shows someone their own manager from another organisation, and only basic facts', async () => {
    const kelechi = await t.as('kelechi');
    const manager = await kelechi.get(`/employees/${t.userId('ngozi')}`).expect(200);
    expect(manager.body).toMatchObject({ firstName: 'Ngozi', memberships: [], details: null, status: null });
    await (await t.as('zainab')).get(`/employees/${t.userId('ngozi')}`).expect(404);
  });

  it('cannot be bypassed with filters or a direct id', async () => {
    const kelechi = await t.as('kelechi');
    const spotride = t.seed.organisations.get('spotride');
    expect((await kelechi.get(`/employees?organisationId=${spotride}`)).body.total).toBe(0);
    expect((await kelechi.get('/employees?search=bola')).body.total).toBe(0);
    expect((await kelechi.get(`/departments?organisationId=${spotride}`)).body).toEqual([]);
    await kelechi.get(`/employees/${t.userId('bola')}`).expect(404);
  });

  it('limits a contractor to one team and a lead to managing theirs', async () => {
    const grace = await t.as('grace');
    expect((await grace.get('/teams')).body.map((x: any) => x.name)).toEqual(['Mobile']);
    expect((await grace.get('/employees')).body.items.map((p: any) => p.firstName).sort()).toEqual(['Grace', 'Zainab']);

    const amara = await t.as('amara');
    const mobile = t.seed.teams.get('spoteat/Engineering/Mobile');
    await amara.patch(`/teams/${mobile}`, { name: 'Taken' }).expect(404);
  });

  it('lets the CEO see everyone', async () => {
    const ceo = await t.as('adaeze');
    expect((await ceo.get('/employees?pageSize=100')).body.total).toBe(t.seed.people);
    const overview = await ceo.get('/executive/overview').expect(200);
    expect(overview.body.people).toBe(t.seed.people);
    expect(overview.body.byOrganisation).toHaveLength(5);
  });

  it('keeps executive reporting from administrators and operations', async () => {
    for (const name of ['tunde', 'ngozi', 'halima', 'chidi']) {
      await (await t.as(name)).get('/executive/overview').expect(403);
    }
  });
});

describe('privilege escalation', () => {
  const place = (slug: string) => ({ organisationId: t.seed.organisations.get(slug) });

  it('stops HR from granting a role stronger than their own', async () => {
    const halima = await t.as('halima');
    for (const key of ['ceo', 'super_admin']) {
      const res = await halima
        .post(`/employees/${t.userId('kelechi')}/roles`, { roleId: await t.roleId(key), ...place('spoteat') })
        .expect(403);
      expect(res.body.code).toBe('ROLE_ABOVE_YOURS');
    }
    await halima
      .post(`/employees/${t.userId('kelechi')}/roles`, { roleId: await t.roleId('project_manager'), ...place('spoteat') })
      .expect(201);
  });

  it('stops a super administrator from creating a CEO, directly or through a custom role', async () => {
    const tunde = await t.as('tunde');
    await tunde
      .post(`/employees/${t.userId('kelechi')}/roles`, { roleId: await t.roleId('ceo'), ...place('spoteat') })
      .expect(403);
    await tunde
      .post('/roles', { name: 'Shadow CEO', description: '', permissions: ['executive.view'], ...place('spotless') })
      .expect(403);
  });

  it('stops people from changing their own roles or status', async () => {
    const tunde = await t.as('tunde');
    const roleId = await t.roleId('employee');
    await tunde.post(`/employees/${t.userId('tunde')}/roles`, { roleId, ...place('spotless') }).expect(403);
    await tunde.post(`/employees/${t.userId('tunde')}/status`, { status: 'SUSPENDED', reason: 'test' }).expect(403);
  });

  it('stops HR from acting on people who outrank them', async () => {
    const halima = await t.as('halima');
    for (const name of ['adaeze', 'tunde']) {
      const res = await halima
        .post(`/employees/${t.userId(name)}/status`, { status: 'SUSPENDED', reason: 'coup' })
        .expect(403);
      expect(res.body.code).toBe('OUTRANKED');
      await halima.patch(`/employees/${t.userId(name)}`, { jobTitle: 'Intern' }).expect(403);
    }
    const ceo = await t.prisma.user.findUniqueOrThrow({
      where: { id: t.userId('adaeze') },
      include: { roleAssignments: true },
    });
    await halima.delete(`/employees/${ceo.id}/roles/${ceo.roleAssignments[0]!.id}`).expect(403);
  });

  it('keeps an administrator of one subsidiary inside it', async () => {
    const roleId = await t.roleId('super_admin');
    const ceo = await t.as('adaeze');
    await ceo.post(`/employees/${t.userId('zainab')}/roles`, { roleId, ...place('spoteat') }).expect(201);

    const zainab = await t.as('zainab');
    expect((await zainab.get('/organisations')).body.map((o: any) => o.slug)).toEqual(['spoteat']);
    await zainab.post('/departments', { name: 'Raiders', ...place('spotride') }).expect(403);
    await zainab.post(`/employees/${t.userId('kelechi')}/roles`, { roleId, ...place('spotride') }).expect(403);
    await zainab
      .post(`/employees/${t.userId('kelechi')}/roles`, { roleId, includeDescendants: true, ...place('spoteat') })
      .expect(403);
    await zainab
      .post('/roles', { name: 'Local', description: '', permissions: [], ...place('spoteat') })
      .expect(403);

    const orgs = new Set((await zainab.get('/audit-logs?limit=100')).body.items.map((i: any) => i.organisationName));
    expect(orgs).toEqual(new Set(['SpotEat']));
    const attempts = await zainab.get('/security/login-attempts?limit=100').expect(200);
    expect(attempts.body.items.every((a: any) => a.reason !== 'unknown_account')).toBe(true);
  });

  it('ignores a role once it expires', async () => {
    const ceo = await t.as('adaeze');
    const roleId = await t.roleId('head_of_operations');
    const soon = new Date(Date.now() + 3_600_000).toISOString();
    await ceo.post(`/employees/${t.userId('musa')}/roles`, { roleId, expiresAt: soon, ...place('spotcloud') }).expect(201);
    const musa = await t.as('musa');
    await musa.get('/roles').expect(200);
    await t.prisma.roleAssignment.updateMany({
      where: { userId: t.userId('musa'), roleId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await musa.get('/roles').expect(403);
  });
});
