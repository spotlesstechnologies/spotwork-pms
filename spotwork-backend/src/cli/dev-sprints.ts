import { addDays, startOf, today } from '../common/company-day.js';
import type { PrismaClient } from '../generated/prisma/client.js';
import { recordSprintDay } from '../projects/sprint-days.js';
import { openTask } from '../projects/workflow.js';
import { SAMPLE_PROJECTS } from './dev-projects.js';

/** DEVELOPMENT SEED DATA. Fictional sprints for the first sample project. */
const { key, name } = SAMPLE_PROJECTS[0]!;
/** Points by task number. */
const RUNNING = { 1: 8, 4: 3, 5: 3, 6: 5 };
const NEXT = { 7: 2 };
const FINISHED = [
  { title: 'Agree which checkout steps to remove', points: 5, sprint: 'last', doneDaysAgo: 14 },
  { title: 'Remember the last payment method', points: 8, sprint: 'last', doneDaysAgo: 9 },
  { title: 'Shorten the address form to one screen', points: 5, sprint: 'running', doneDaysAgo: 2 },
] as const;

/** Does nothing once there is a sprint, or if the sample project is not there. */
export async function seedSprints(prisma: PrismaClient): Promise<boolean> {
  if (await prisma.sprint.count()) return false;
  const project = await prisma.project.findFirst({ where: { key, name }, include: { statuses: { where: { category: 'DONE' } } } });
  const done = project?.statuses[0];
  if (!project || !done) return false;
  const projectId = project.id;
  const day = (offset: number) => addDays(today(), offset);
  const morning = (offset: number) => new Date(startOf(day(offset)).getTime() + 10 * 3_600_000);

  await prisma.$transaction(
    async (tx) => {
      const last = await tx.sprint.create({
        data: {
          projectId,
          name: 'Sprint 1',
          goal: 'Know what to build, and remove the slowest step.',
          startDate: day(-19),
          endDate: day(-6),
          startedAt: morning(-19),
          completedAt: morning(-6),
          committedPoints: 16,
          committedTasks: 3,
          days: {
            create: ([[-19, 0, 0], [-14, 5, 1], [-9, 13, 2], [-6, 13, 2]] as const).map(([ago, donePoints, doneTasks]) => ({
              date: day(ago),
              totalPoints: 16,
              donePoints,
              totalTasks: 3,
              doneTasks,
            })),
          },
        },
      });
      const running = await tx.sprint.create({
        data: {
          projectId,
          name: 'Sprint 2',
          goal: 'Customers can order with a saved address.',
          startDate: day(-5),
          endDate: day(8),
          startedAt: morning(-5),
          committedPoints: 0,
          committedTasks: 0,
        },
      });
      const next = await tx.sprint.create({
        data: { projectId, name: 'Sprint 3', goal: 'Restaurants know what is changing.', startDate: day(9), endDate: day(22) },
      });

      for (const [sprintId, sizes] of [[running.id, RUNNING], [next.id, NEXT]] as const) {
        for (const [number, points] of Object.entries(sizes)) {
          await tx.task.updateMany({
            where: { projectId, number: Number(number), parentId: null, ...openTask },
            data: { points, sprintId },
          });
        }
      }
      for (const { title, points, sprint, doneDaysAgo } of FINISHED) {
        const { nextTaskNumber } = await tx.project.update({ where: { id: projectId }, data: { nextTaskNumber: { increment: 1 } } });
        await tx.task.create({
          data: {
            projectId,
            title,
            points,
            number: nextTaskNumber - 1,
            position: nextTaskNumber,
            rank: nextTaskNumber,
            statusId: done.id,
            sprintId: sprint === 'last' ? last.id : running.id,
            creatorId: project.ownerId,
            createdAt: morning(-20),
            completedAt: morning(-doneDaysAgo),
            activity: { create: { actorId: project.ownerId, field: 'created', createdAt: morning(-20) } },
          },
        });
      }

      // The running sprint's history has to end where its tasks really are.
      await recordSprintDay(tx, projectId);
      const { totalPoints, totalTasks } = await tx.sprintDay.findFirstOrThrow({ where: { sprintId: running.id } });
      await tx.sprintDay.createMany({
        data: [
          { sprintId: running.id, date: day(-5), totalPoints, donePoints: 0, totalTasks, doneTasks: 0 },
          { sprintId: running.id, date: day(-2), totalPoints, donePoints: 5, totalTasks, doneTasks: 1 },
        ],
      });
      await tx.sprint.update({ where: { id: running.id }, data: { committedPoints: totalPoints, committedTasks: totalTasks } });
    },
    { timeout: 60_000 },
  );
  return true;
}
