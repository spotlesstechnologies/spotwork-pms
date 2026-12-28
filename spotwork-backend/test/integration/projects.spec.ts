import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SAMPLE_PROJECTS } from '../../src/cli/dev-projects.js';
import { createTestApp, type TestApp } from '../support/app.js';

type Caller = Awaited<ReturnType<TestApp['as']>>;
let t: TestApp;
let chidi: Caller; // owns EAT, heads its department
let seun: Caller; // member of EAT
let bola: Caller; // project manager in SpotRide
let ceo: Caller;
let eat: string;
let ride: string;
/** Status ids of EAT by name. */
let status: Record<string, string>;

beforeAll(async () => {
  t = await createTestApp();
  [chidi, seun, bola, ceo] = await Promise.all([t.as('chidi'), t.as('seun'), t.as('bola'), t.as('adaeze')]);
  eat = t.seed.projects.get('EAT')!;
  ride = t.seed.projects.get('RIDE')!;
  status = await statusesOf(eat);
});
afterAll(() => t.close());

const orgId = (slug: string) => t.seed.organisations.get(slug)!;
const statusesOf = async (projectId: string) =>
  Object.fromEntries((await ceo.get(`/projects/${projectId}`)).body.statuses.map((s: any) => [s.name, s.id]));
const newTask = async (title: string, body: object = {}) =>
  (await chidi.post(`/projects/${eat}/tasks`, { title, ...body }).expect(201)).body;
const move = (who: Caller, id: string, name: string, beforeId?: string) => who.post(`/tasks/${id}/move`, { statusId: status[name], beforeId });

describe('who can see a project', () => {
  it('hides it, in lists, search and direct links, from anyone who is neither a member nor holds a covering permission', async () => {
    const [task] = (await chidi.get(`/tasks?projectId=${eat}&pageSize=100`)).body.items;
    // A project manager elsewhere, a head of another company's department's member, and a colleague with no part in RIDE.
    for (const outsider of [bola, await t.as('ibrahim')]) {
      expect((await outsider.get('/projects')).body.items.map((p: any) => p.key)).not.toContain('EAT');
      expect((await outsider.get('/projects?search=checkout')).body.total).toBe(0);
      expect((await outsider.get(`/tasks?projectId=${eat}`)).body.total).toBe(0);
      expect((await outsider.get('/tasks?search=EAT-1')).body.total).toBe(0);
      expect((await outsider.get(`/tasks?assigneeId=${t.userId('seun')}`)).body.total).toBe(0);
      await outsider.get(`/projects/${eat}`).expect(404);
      await outsider.get(`/projects/${eat}/board`).expect(404);
      await outsider.get('/tasks/EAT-1').expect(404);
      await outsider.get(`/tasks/${task.id}`).expect(404);
      await outsider.patch(`/tasks/${task.id}`, { title: 'Mine now' }).expect(404);
      await move(outsider, task.id, 'Cancelled').expect(404);
      await outsider.post(`/tasks/${task.id}/comments`, { body: 'hello' }).expect(404);
      await outsider.post(`/projects/${eat}/tasks`, { title: 'Sneaked in' }).expect(404);
      await outsider.patch(`/projects/${eat}`, { name: 'Taken' }).expect(404);
    }
  });

  it('shows members their projects, and oversight roles those in their scope', async () => {
    const keys = async (name: string) => (await (await t.as(name)).get('/projects')).body.items.map((p: any) => p.key).sort();
    expect(await keys('kelechi')).toEqual(['EAT']);
    expect(await keys('grace')).toEqual(['EAT']);
    expect(await keys('musa')).toEqual([]);
    expect(await keys('chidi')).toEqual(['EAT']);
    expect(await keys('ngozi')).toEqual(['BRAND', 'EAT', 'RIDE']);
    expect(await keys('halima')).toEqual([]);
  });

  it('ends access the moment someone is removed, and frees their tasks', async () => {
    const task = await newTask('Handover', { assigneeIds: [t.userId('zainab')] });
    const zainab = await t.as('zainab');
    await zainab.get(`/tasks/${task.ref}`).expect(200);
    await chidi.delete(`/projects/${eat}/members/${t.userId('zainab')}`).expect(204);
    await zainab.get(`/tasks/${task.ref}`).expect(404);
    expect((await chidi.get(`/tasks/${task.ref}`)).body.assignees).toEqual([]);
    await chidi.post(`/projects/${eat}/members`, { userId: t.userId('zainab'), role: 'MEMBER' }).expect(200);
  });
});

describe('running a project', () => {
  it('creates one with a workflow, an owner and a first task numbered from one', async () => {
    const body = { organisationId: orgId('spotride'), key: 'FLEET', name: 'Fleet upkeep', startDate: '2027-01-04', dueDate: '2027-03-01' };
    const { body: p } = await bola.post('/projects', body).expect(201);
    expect(p).toMatchObject({ key: 'FLEET', owner: { firstName: 'Bola' }, status: 'PLANNING', canManage: true, openTasks: 0 });
    expect(p.statuses.map((s: any) => s.name)).toEqual([
      'Backlog', 'To Do', 'In Progress', 'Blocked', 'Under Review', 'Testing', 'Approved', 'Completed', 'Reopened', 'Cancelled',
    ]);
    const { body: task } = await bola.post(`/projects/${p.id}/tasks`, { title: 'Count the vans' }).expect(201);
    expect(task).toMatchObject({ ref: 'FLEET-1', status: { name: 'To Do' }, creator: { firstName: 'Bola' } });
    expect((await bola.post('/projects', body).expect(409)).body.code).toBe('ALREADY_EXISTS');
    expect((await bola.post('/projects', { ...body, key: 'FLEETB', dueDate: '2027-01-01' }).expect(400)).body.code).toBe('INVALID_DATES');
    await bola.post('/projects', { ...body, key: 'fleet' }).expect(400);
  });

  it('is only created where the role reaches', async () => {
    await bola.post('/projects', { organisationId: orgId('spoteat'), key: 'NOPE', name: 'Elsewhere' }).expect(403);
    await seun.post('/projects', { organisationId: orgId('spoteat'), key: 'NOPE', name: 'No role' }).expect(403);
    // A department head creates inside the department, not across the company.
    await chidi.post('/projects', { organisationId: orgId('spoteat'), key: 'NOPE', name: 'Too wide' }).expect(403);
  });

  it('keeps members, viewers and managers to what each may do', async () => {
    await seun.patch(`/projects/${eat}`, { health: 'ON_TRACK' }).expect(403);
    await seun.post(`/projects/${eat}/members`, { userId: t.userId('seun'), role: 'MANAGER' }).expect(403);

    await chidi.post(`/projects/${eat}/members`, { userId: t.userId('grace'), role: 'VIEWER' }).expect(200);
    const grace = await t.as('grace');
    const board = (await grace.get(`/projects/${eat}/board`).expect(200)).body;
    expect(board.some((c: any) => c.assignees.some((a: any) => a.firstName === 'Grace'))).toBe(false);
    await grace.post(`/projects/${eat}/tasks`, { title: 'Not allowed' }).expect(403);
    await grace.post(`/tasks/${board[0].id}/comments`, { body: 'Not allowed' }).expect(403);
    expect((await grace.get(`/tasks/${board[0].id}`)).body).toMatchObject({ canEdit: false, moves: [] });
    const refused = await chidi.post(`/projects/${eat}/tasks`, { title: 'For a viewer', assigneeIds: [t.userId('grace')] }).expect(400);
    expect(refused.body.code).toBe('NOT_A_MEMBER');
    await chidi.post(`/projects/${eat}/members`, { userId: t.userId('grace'), role: 'MEMBER' }).expect(200);
  });

  it('always has an owner who can manage it, and only takes people the manager can see', async () => {
    expect((await chidi.delete(`/projects/${eat}/members/${t.userId('chidi')}`).expect(409)).body.code).toBe('OWNER_STAYS');
    await chidi.post(`/projects/${eat}/members`, { userId: t.userId('chidi'), role: 'VIEWER' }).expect(409);
    const unseen = await chidi.post(`/projects/${eat}/members`, { userId: t.userId('emeka'), role: 'MEMBER' }).expect(400);
    expect(unseen.body.code).toBe('PERSON_UNAVAILABLE');
    expect((await chidi.patch(`/projects/${eat}`, { ownerId: t.userId('emeka') }).expect(400)).body.code).toBe('NOT_A_MEMBER');
  });

  it('becomes read-only when archived, and protects its organisation from being archived first', async () => {
    const { body: p } = await ceo.post('/projects', { organisationId: orgId('spot-os'), key: 'OLD', name: 'Finished' }).expect(201);
    const { body: task } = await ceo.post(`/projects/${p.id}/tasks`, { title: 'Last one' }).expect(201);
    await ceo.patch(`/projects/${p.id}`, { archived: true }).expect(200);
    expect((await ceo.patch(`/tasks/${task.id}`, { title: 'Changed' }).expect(409)).body.code).toBe('PROJECT_ARCHIVED');
    expect((await ceo.get('/projects')).body.items.some((x: any) => x.key === 'OLD')).toBe(false);
    expect((await ceo.get('/projects?state=ARCHIVED')).body.items.map((x: any) => x.key)).toEqual(['OLD']);
    expect((await ceo.get('/tasks?search=OLD-1')).body.total).toBe(0);
    await ceo.patch(`/projects/${p.id}`, { archived: false }).expect(200);
    await ceo.patch(`/tasks/${task.id}`, { title: 'Changed' }).expect(200);
    await ceo.patch(`/departments/${t.seed.departments.get('spotless/Marketing')}`, { archived: true }).expect(409);
  });

  it('records project changes in the audit log', async () => {
    await chidi.patch(`/projects/${eat}`, { health: 'OFF_TRACK' }).expect(200);
    const row = await t.prisma.auditLog.findFirstOrThrow({ where: { action: 'project.updated', resourceId: eat }, orderBy: { id: 'desc' } });
    expect(row).toMatchObject({ actorId: t.userId('chidi'), metadata: { key: 'EAT', changes: { health: 'OFF_TRACK' } } });
  });
});

describe('tasks', () => {
  it('keeps a history of what changed, from what, to what', async () => {
    const task = await newTask('Write release notes');
    await seun
      .patch(`/tasks/${task.id}`, { priority: 'HIGH', dueDate: '2027-02-01', estimateHours: 2.5 })
      .expect(200);
    await chidi.patch(`/tasks/${task.id}`, { assigneeIds: [t.userId('seun')] }).expect(200);
    await move(seun, task.id, 'In Progress').expect(200);
    const { body } = await seun.post(`/tasks/${task.id}/comments`, { body: ' Started ' }).expect(201);
    expect(body).toMatchObject({ estimateHours: 2.5, comments: [{ body: 'Started', author: { firstName: 'Seun' }, canDelete: true }] });
    expect(body.activity.map((a: any) => [a.field, a.from, a.to]).reverse()).toEqual([
      ['created', null, null],
      ['priority', 'MEDIUM', 'HIGH'],
      ['dueDate', null, '2027-02-01'],
      ['estimate', null, '2.5'],
      ['assignees', null, 'Seun Alabi'],
      ['status', 'To Do', 'In Progress'],
    ]);
    // Saving the same values again is not a change.
    const again = await seun.patch(`/tasks/${task.id}`, { priority: 'HIGH', assigneeIds: [t.userId('seun')] }).expect(200);
    expect(again.body.activity).toHaveLength(6);
  });

  it('is handed out by managers and leaders, never by members, not even to themselves', async () => {
    const [seunId, zainabId] = [t.userId('seun'), t.userId('zainab')];
    const refused = await seun.post(`/projects/${eat}/tasks`, { title: 'For me', assigneeIds: [seunId] }).expect(403);
    expect(refused.body.code).toBe('MANAGERS_ASSIGN');
    const { body: task } = await seun.post(`/projects/${eat}/tasks`, { title: 'Found a fault' }).expect(201);
    expect(task.assignees).toEqual([]);
    for (const assigneeIds of [[seunId], [zainabId]]) await seun.patch(`/tasks/${task.id}`, { title: 'Taken', assigneeIds }).expect(403);
    expect((await seun.post('/tasks/bulk', { ids: [task.id], assigneeIds: [seunId] }).expect(200)).body).toMatchObject({ changed: 0, left: [{ ref: task.ref }] });
    expect((await seun.get(`/tasks/${task.id}`)).body).toMatchObject({ title: 'Found a fault', assignees: [] });

    await chidi.patch(`/tasks/${task.id}`, { assigneeIds: [seunId] }).expect(200);
    // A member keeps working on it, but cannot hand it on, give it back or copy it to someone.
    await seun.patch(`/tasks/${task.id}`, { title: 'Fault found', assigneeIds: [seunId] }).expect(200);
    for (const assigneeIds of [[], [zainabId], [seunId, zainabId]]) await seun.patch(`/tasks/${task.id}`, { assigneeIds }).expect(403);
    await seun.post(`/tasks/${task.id}/copy`, { title: 'Another', subtasks: false, assignees: true }).expect(403);
    expect((await seun.post(`/tasks/${task.id}/copy`, { title: 'Another', subtasks: false, assignees: false }).expect(201)).body.assignees).toEqual([]);

    // Authority over every project is enough, without being in this one.
    const ceo = await t.as('adaeze');
    expect((await ceo.patch(`/tasks/${task.id}`, { assigneeIds: [zainabId] }).expect(200)).body.assignees).toMatchObject([{ firstName: 'Zainab' }]);
  });

  it("lets people remove their own comments, and managers anyone's", async () => {
    const task = await newTask('Discuss');
    const { body } = await chidi.post(`/tasks/${task.id}/comments`, { body: 'By the owner' }).expect(201);
    await seun.delete(`/tasks/${task.id}/comments/${body.comments[0].id}`).expect(403);
    const mine = await seun.post(`/tasks/${task.id}/comments`, { body: 'By Seun' }).expect(201);
    await chidi.delete(`/tasks/${task.id}/comments/${mine.body.comments[1].id}`).expect(204);
  });

  it('refuses a status change the workflow does not allow', async () => {
    const task = await newTask('Straight to done');
    expect((await move(seun, task.id, 'Completed').expect(409)).body.code).toBe('MOVE_NOT_ALLOWED');
    const foreign = (await statusesOf(ride))['In Progress'];
    expect((await seun.post(`/tasks/${task.id}/move`, { statusId: foreign }).expect(409)).body.code).toBe('MOVE_NOT_ALLOWED');
    const notNew = await chidi.post(`/projects/${eat}/tasks`, { title: 'Born finished', statusId: status['Completed'] }).expect(400);
    expect(notNew.body.code).toBe('INVALID_STATUS');
    const { body } = await seun.get(`/tasks/${task.id}`);
    expect(body.moves.map((m: any) => m.name)).toEqual(['Backlog', 'In Progress', 'Blocked', 'Cancelled']);
  });

  it('finishes only after its subtasks and the tasks it waits for', async () => {
    const [main, blocker] = [await newTask('Launch'), await newTask('Sign the contract')];
    const sub = await newTask('Book the venue', { parentId: main.id });
    expect((await chidi.post(`/projects/${eat}/tasks`, { title: 'Too deep', parentId: sub.id }).expect(400)).body.code).toBe('INVALID_PARENT');
    await seun.post(`/tasks/${main.id}/blockers`, { ref: blocker.ref.toLowerCase() }).expect(201);
    for (const { id } of [main, blocker, sub]) await move(seun, id, 'In Progress').expect(200);
    expect((await move(seun, main.id, 'Completed').expect(409)).body.code).toBe('WAITING');
    await move(seun, blocker.id, 'Completed').expect(200);
    expect((await move(seun, main.id, 'Completed').expect(409)).body.code).toBe('OPEN_SUBTASKS');
    await move(seun, sub.id, 'Cancelled').expect(200);
    const done = await move(seun, main.id, 'Completed').expect(200);
    expect(done.body).toMatchObject({ status: { category: 'DONE' }, completedAt: expect.any(String), waiting: false });
    expect((await move(seun, main.id, 'Reopened').expect(200)).body.completedAt).toBeNull();
  });

  it('can never wait for itself, through any chain', async () => {
    const [a, b, c] = [await newTask('Task A'), await newTask('Task B'), await newTask('Task C')];
    const sub = await newTask('Part of A', { parentId: a.id });
    const block = (task: any, by: any) => seun.post(`/tasks/${task.id}/blockers`, { ref: by.ref });
    await block(b, a).expect(201);
    await block(c, b).expect(201);
    for (const [task, by] of [[a, a], [a, b], [a, c], [sub, a], [sub, c]]) {
      expect((await block(task, by).expect(409)).body.code).toBe('CIRCULAR_DEPENDENCY');
    }
    expect((await seun.post(`/tasks/${a.id}/blockers`, { ref: 'RIDE-1' }).expect(400)).body.code).toBe('INVALID_BLOCKER');
    await seun.delete(`/tasks/${c.id}/blockers/${b.id}`).expect(204);
    await block(a, c).expect(201);
  });

  it('refuses two people building a circle at the same moment', async () => {
    const [a, b] = [await newTask('Left'), await newTask('Right')];
    const results = await Promise.all([
      seun.post(`/tasks/${a.id}/blockers`, { ref: b.ref }),
      chidi.post(`/tasks/${b.id}/blockers`, { ref: a.ref }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('finds work by assignee, state, words and reference', async () => {
    const mine = await seun.get(`/tasks?assigneeId=${t.userId('seun')}&state=OPEN`);
    expect(mine.body.items.every((x: any) => x.assignees.some((a: any) => a.firstName === 'Seun'))).toBe(true);
    expect((await seun.get('/tasks?search=eat-4')).body.items.map((x: any) => x.ref)).toEqual(['EAT-4']);
    const overdue = await seun.get('/tasks?state=OVERDUE');
    expect(overdue.body.items.map((x: any) => [x.ref, x.overdue])).toEqual([['EAT-4', true]]);
    await seun.get('/tasks?state=LATE').expect(400);
  });
});

describe('the board', () => {
  const column = async (name: string) =>
    (await seun.get(`/projects/${eat}/board`)).body.filter((c: any) => c.status.name === name).map((c: any) => c.ref);

  it('puts a card exactly where it was dropped', async () => {
    const cards = [await newTask('One'), await newTask('Two'), await newTask('Three')];
    for (const card of cards) await move(seun, card.id, 'Blocked').expect(200);
    const [one, two, three] = cards;
    await move(seun, three.id, 'Blocked', one.id).expect(200);
    expect(await column('Blocked')).toEqual([three.ref, one.ref, two.ref]);
    await move(seun, three.id, 'Blocked').expect(200);
    expect(await column('Blocked')).toEqual([one.ref, two.ref, three.ref]);
  });

  it('never loses or duplicates a card when many are moved at once', async () => {
    const cards = await Promise.all(Array.from({ length: 12 }, (_, i) => newTask(`Card ${i}`)));
    expect(new Set(cards.map((c) => c.ref)).size).toBe(12);
    const before = (await seun.get(`/projects/${eat}/board`)).body.map((c: any) => c.ref).sort();
    // Two people move every card at the same time, each aiming beside one that is also moving.
    const results = await Promise.all(
      cards.flatMap((card, i) => {
        const beside = cards[(i + 1) % cards.length].id;
        return [move(seun, card.id, 'In Progress', beside), move(chidi, card.id, 'Blocked', beside)];
      }),
    );
    // In Progress and Blocked lead to each other, so whichever comes second is still allowed.
    expect(results.map((r) => r.status)).toEqual(results.map(() => 200));
    expect((await seun.get(`/projects/${eat}/board`)).body.map((c: any) => c.ref).sort()).toEqual(before);
    for (const name of ['In Progress', 'Blocked']) {
      const rows = await t.prisma.task.findMany({ where: { statusId: status[name] }, orderBy: { position: 'asc' } });
      expect(new Set(rows.map((r) => r.position)).size).toBe(rows.length);
    }
  });
});

describe('delivery figures', () => {
  const total = async (path: string) => (await ceo.get(path)).body.total;

  it('agree with the lists they open, for the group and for one company', async () => {
    for (const organisationId of ['', orgId('spotride')]) {
      const { body: d } = await ceo.get(`/projects/delivery?organisationId=${organisationId}`.replace(/\?organisationId=$/, '')).expect(200);
      const in_ = organisationId ? `&organisationId=${organisationId}` : '';
      expect(d.openProjects).toBeGreaterThan(0);
      expect(d.overdueTasks).toBeGreaterThan(0);
      expect(await total(`/projects?state=OPEN${in_}`)).toBe(d.openProjects);
      expect(await total(`/tasks?state=OPEN${in_}`)).toBe(d.openTasks);
      expect(await total(`/tasks?state=OVERDUE${in_}`)).toBe(d.overdueTasks);
      expect(await total(`/tasks?state=UNASSIGNED${in_}`)).toBe(d.unassignedTasks);
      for (const h of d.byHealth) expect(await total(`/projects?state=OPEN&health=${h.health}${in_}`)).toBe(h.count);
      for (const o of d.byOrganisation) {
        expect(await total(`/projects?state=OPEN&organisationId=${o.id}`)).toBe(o.openProjects);
        expect(await total(`/tasks?state=OPEN&organisationId=${o.id}`)).toBe(o.openTasks);
        expect(await total(`/tasks?state=OVERDUE&organisationId=${o.id}`)).toBe(o.overdueTasks);
      }
    }
  });

  it('cover only what the asker oversees', async () => {
    const { body } = await chidi.get('/projects/delivery').expect(200);
    expect(body.byOrganisation.map((o: any) => o.name)).toEqual(['SpotEat']);
    await seun.get('/projects/delivery').expect(403);
  });
});

describe('HR and project roles', () => {
  it('appoints and manages project people without gaining sight of projects', async () => {
    const halima = await t.as('halima');
    for (const key of ['project_manager', 'department_head']) {
      await halima
        .post(`/employees/${t.userId('yetunde')}/roles`, { roleId: await t.roleId(key), organisationId: orgId('spot-os') })
        .expect(201);
    }
    await halima.post(`/employees/${t.userId('chidi')}/status`, { status: 'SUSPENDED', reason: 'Check' }).expect(200);
    await halima.post(`/employees/${t.userId('chidi')}/status`, { status: 'ACTIVE', reason: 'Check' }).expect(200);
    await halima.get(`/projects/${eat}`).expect(404);
  });
});

describe('project rules in the database', () => {
  it('will not assign someone outside the project, even past the API', async () => {
    const task = await t.prisma.task.findFirstOrThrow({ where: { projectId: eat } });
    await expect(
      t.prisma.taskAssignee.create({ data: { taskId: task.id, projectId: eat, userId: t.userId('emeka') } }),
    ).rejects.toThrow();
  });

  it('will not mix projects', async () => {
    const [task, other] = await Promise.all([
      t.prisma.task.findFirstOrThrow({ where: { projectId: eat } }),
      t.prisma.task.findFirstOrThrow({ where: { projectId: ride } }),
    ]);
    await expect(t.prisma.task.update({ where: { id: task.id }, data: { statusId: other.statusId } })).rejects.toThrow();
    await expect(
      t.prisma.taskDependency.create({ data: { blockerId: other.id, blockedId: task.id, projectId: eat } }),
    ).rejects.toThrow();
  });

  it('has sample tasks numbered without gaps', async () => {
    const rows = await t.prisma.task.count({ where: { projectId: t.seed.projects.get('BRAND') } });
    expect(rows).toBe(SAMPLE_PROJECTS.find((p) => p.key === 'BRAND')!.tasks.length);
  });
});
