import type { PrismaClient, ProjectHealth, ProjectRole, TaskPriority, TaskType } from '../generated/prisma/client.js';
import { today } from '../common/company-day.js';
import { createDefaultWorkflow, isClosed } from '../projects/workflow.js';

interface SampleTask {
  title: string;
  status: string;
  for?: string[];
  type?: TaskType;
  priority?: TaskPriority;
  /** Days from today. */
  due?: number;
  hours?: number;
  /** Positions in this list. */
  partOf?: number;
  waitsFor?: number;
}
interface SampleProject {
  key: string;
  name: string;
  description: string;
  at: [organisation: string, department: string];
  owner: string;
  health: ProjectHealth;
  due: number;
  members: Record<string, ProjectRole>;
  tasks: SampleTask[];
}

/** DEVELOPMENT SEED DATA. Every project, task and deadline here is fictional. */
export const SAMPLE_PROJECTS: SampleProject[] = [
  {
    key: 'EAT',
    name: 'Checkout refresh',
    description: 'Make ordering quicker: fewer steps, saved addresses and clearer delivery times.',
    at: ['spoteat', 'Engineering'],
    owner: 'chidi',
    health: 'AT_RISK',
    due: 30,
    members: { amara: 'MANAGER', seun: 'MEMBER', zainab: 'MEMBER', grace: 'MEMBER', kelechi: 'MEMBER' },
    tasks: [
      { title: 'Save delivery addresses to the account', status: 'In Progress', for: ['seun'], type: 'STORY', priority: 'HIGH', due: 3, hours: 16 },
      { title: 'Store addresses in the customer service', status: 'Completed', for: ['seun'], partOf: 0, hours: 6 },
      { title: 'Address picker on the checkout screen', status: 'In Progress', for: ['grace'], partOf: 0, due: 2, hours: 8 },
      { title: 'Payment button can be pressed twice', status: 'Under Review', for: ['amara'], type: 'BUG', priority: 'URGENT', due: -2, hours: 3 },
      { title: 'Test the new checkout on older Android phones', status: 'To Do', for: ['zainab'], priority: 'HIGH', due: 6, waitsFor: 0 },
      { title: 'Collect feedback from ten partner restaurants', status: 'In Progress', for: ['kelechi'], due: 1, hours: 10 },
      { title: 'Update the restaurant onboarding guide', status: 'To Do', for: ['kelechi'], priority: 'LOW', due: 12 },
      { title: 'Show a delivery time before payment', status: 'Backlog', type: 'STORY' },
    ],
  },
  {
    key: 'RIDE',
    name: 'Driver onboarding',
    description: 'Cut the time from a driver applying to their first trip.',
    at: ['spotride', 'Engineering'],
    owner: 'bola',
    health: 'ON_TRACK',
    due: 60,
    members: { emeka: 'MEMBER' },
    tasks: [
      { title: 'Check documents within one day', status: 'In Progress', for: ['emeka'], priority: 'HIGH', due: 4 },
      { title: 'Book the inspection from the driver app', status: 'To Do', for: ['bola'], type: 'STORY', due: 15 },
      { title: 'Translate the training videos', status: 'Blocked', due: -5 },
    ],
  },
  {
    key: 'BRAND',
    name: 'One Spotless campaign',
    description: 'Introduce the group and its companies as one family.',
    at: ['spotless', 'Marketing'],
    owner: 'folake',
    health: 'ON_TRACK',
    due: 45,
    members: { ibrahim: 'MEMBER' },
    tasks: [
      { title: 'Agree the campaign message', status: 'Completed', for: ['folake'], priority: 'HIGH' },
      { title: 'Plan the first month of posts', status: 'In Progress', for: ['ibrahim'], due: 7 },
      { title: 'Photograph the SpotRide fleet', status: 'To Do', for: ['ibrahim'], due: 20 },
    ],
  },
];

const inDays = (days: number | undefined) => (days === undefined ? null : new Date(today().getTime() + days * 86_400_000));

/** Ids are keyed the way seedDevelopmentData returns them. Returns project ids by key. */
export async function seedProjects(
  prisma: PrismaClient,
  at: { organisations: Map<string, string>; departments: Map<string, string>; users: Map<string, string> },
) {
  const projects = new Map<string, string>();
  await prisma.$transaction(
    async (tx) => {
      for (const p of SAMPLE_PROJECTS) {
        const [org, department] = p.at;
        const user = (name: string) => at.users.get(name)!;
        const { id: projectId } = await tx.project.create({
          data: {
            key: p.key,
            name: p.name,
            description: p.description,
            organisationId: at.organisations.get(org)!,
            departmentId: at.departments.get(`${org}/${department}`)!,
            ownerId: user(p.owner),
            status: 'ACTIVE',
            health: p.health,
            startDate: inDays(-14),
            dueDate: inDays(p.due),
            nextTaskNumber: p.tasks.length + 1,
            members: {
              create: [
                { userId: user(p.owner), role: 'MANAGER' },
                ...Object.entries(p.members).map(([name, role]) => ({ userId: user(name), role })),
              ],
            },
          },
        });
        projects.set(p.key, projectId);
        const statuses = await createDefaultWorkflow(tx, projectId);
        const categories = new Map((await tx.workflowStatus.findMany({ where: { projectId } })).map((s) => [s.name, s.category]));
        const ids: string[] = [];
        for (const [index, t] of p.tasks.entries()) {
          const task = await tx.task.create({
            data: {
              projectId,
              number: index + 1,
              position: index + 1,
              rank: t.partOf === undefined ? index + 1 : 0,
              title: t.title,
              type: t.type,
              priority: t.priority,
              statusId: statuses.get(t.status)!,
              completedAt: isClosed(categories.get(t.status)!) ? new Date() : null,
              parentId: t.partOf === undefined ? null : ids[t.partOf],
              creatorId: user(p.owner),
              dueDate: inDays(t.due),
              estimateHours: t.hours,
              activity: { create: { actorId: user(p.owner), field: 'created' } },
            },
          });
          ids.push(task.id);
          await tx.taskAssignee.createMany({ data: (t.for ?? []).map((name) => ({ taskId: task.id, projectId, userId: user(name) })) });
          if (t.waitsFor !== undefined) {
            await tx.taskDependency.create({ data: { blockerId: ids[t.waitsFor]!, blockedId: task.id, projectId } });
          }
        }
      }
    },
    { timeout: 60_000 },
  );
  return projects;
}

/**
 * For a development database made before projects existed. Does nothing once
 * there is a project, or if the fictional people are not all there.
 */
export async function addProjectsToExisting(prisma: PrismaClient, emailsOf: (name: string) => string[]) {
  if (await prisma.project.count()) return false;
  const orgs = await prisma.organisation.findMany({ include: { departments: true } });
  const at = {
    organisations: new Map(orgs.map((o) => [o.slug, o.id])),
    departments: new Map<string, string>(orgs.flatMap((o) => o.departments.map((d) => [`${o.slug}/${d.name}`, d.id] as const))),
    users: new Map<string, string>(),
  };
  for (const p of SAMPLE_PROJECTS) {
    if (!at.departments.has(p.at.join('/'))) return false;
    for (const name of [p.owner, ...Object.keys(p.members)]) {
      const user = await prisma.user.findFirst({ where: { email: { in: emailsOf(name) } } });
      if (!user) return false;
      at.users.set(name, user.id);
    }
  }
  await seedProjects(prisma, at);
  return true;
}
