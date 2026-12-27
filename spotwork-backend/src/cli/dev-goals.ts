import { addDays, today } from '../common/company-day.js';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import type { TemplateContent } from '../projects/template-content.js';
import { openTask } from '../projects/workflow.js';
import { SAMPLE_PROJECTS } from './dev-projects.js';

/** DEVELOPMENT SEED DATA. Fictional, for the first sample project and its organisation. */
const { key, name } = SAMPLE_PROJECTS[0]!;
/** By task number. */
const EPICS = [
  { name: 'Order in under a minute', description: 'Returning customers never type the same thing twice.', tasks: [1, 4] },
  { name: 'Restaurants ready for the change', description: 'Every partner knows what is new before it reaches their customers.', tasks: [6, 7] },
];
const RELEASES = [
  { name: '4.2', notes: 'Saved addresses, and a payment button that cannot be pressed twice.', inDays: 11, tasks: [1, 4, 5] },
  { name: '4.3', notes: '', inDays: 32, tasks: [] },
];
const task = (title: string, startDay: number, dueDay: number, rest: Partial<TemplateContent['tasks'][number]> = {}) => ({
  title, startDay, dueDay, description: '', type: 'TASK' as const, priority: 'MEDIUM' as const, points: null, estimateHours: null,
  parent: null, epic: null, milestone: null, labels: [], waitsFor: [], checklist: [], ...rest,
});
const TEMPLATE: TemplateContent = {
  version: 1,
  statuses: [
    { name: 'To Do', category: 'TODO', next: [1, 3] },
    { name: 'In Progress', category: 'ACTIVE', next: [0, 2, 3] },
    { name: 'Done', category: 'DONE', next: [1] },
    { name: 'Cancelled', category: 'CANCELLED', next: [0] },
  ],
  labels: [{ name: 'Training', colour: 'BLUE' }, { name: 'Paperwork', colour: 'GREY' }],
  epics: [],
  milestones: [{ name: 'First order', description: 'A customer orders and is served.', day: 21 }],
  tasks: [
    task('Sign the agreement', 0, 3, { labels: [1], milestone: 0, checklist: ['Registration papers', 'Bank details'] }),
    task('Photograph the menu', 3, 8, { milestone: 0, waitsFor: [0] }),
    task('Train the kitchen team', 9, 14, { labels: [0], milestone: 0, waitsFor: [0] }),
    task('Place a test order', 15, 18, { milestone: 0, waitsFor: [1, 2] }),
  ],
};

/** Does nothing once any of these exist, or if the sample project is not there. */
export async function seedGoals(prisma: PrismaClient): Promise<boolean> {
  if ((await prisma.epic.count()) + (await prisma.release.count()) + (await prisma.recurringTask.count()) + (await prisma.projectTemplate.count())) return false;
  const project = await prisma.project.findFirst({ where: { key, name } });
  if (!project) return false;
  const { id: projectId, ownerId, organisationId } = project;
  const next = (weekday: number) => addDays(today(), ((weekday - today().getUTCDay() + 6) % 7) + 1);

  await prisma.$transaction(async (tx) => {
    const mine = (numbers: number[]) => ({ projectId, number: { in: numbers }, parentId: null, ...openTask });
    for (const { tasks, ...epic } of EPICS) {
      const { id: epicId } = await tx.epic.create({ data: { ...epic, projectId } });
      await tx.task.updateMany({ where: mine(tasks), data: { epicId } });
    }
    for (const { tasks, inDays, ...release } of RELEASES) {
      const { id: releaseId } = await tx.release.create({ data: { ...release, projectId, targetDate: addDays(today(), inDays) } });
      await tx.task.updateMany({ where: mine(tasks), data: { releaseId } });
    }
    // Always a day to come, so loading this adds no task by itself.
    await tx.recurringTask.create({
      data: {
        projectId,
        title: 'Read the week’s payment failures',
        description: 'Look for a new pattern, and add a task for anything that needs fixing.',
        frequency: 'WEEKLY',
        startDate: next(1),
        nextDate: next(1),
        dueInDays: 1,
        createdById: ownerId,
        assignees: { create: { userId: ownerId, projectId } },
      },
    });
    await tx.projectTemplate.create({
      data: {
        organisationId,
        name: 'Welcome a restaurant',
        description: 'Everything between the first visit and the first order.',
        content: TEMPLATE as unknown as Prisma.InputJsonObject,
        taskCount: TEMPLATE.tasks.length,
        milestoneCount: TEMPLATE.milestones.length,
        createdById: ownerId,
      },
    });
  });
  return true;
}
