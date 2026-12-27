import { addDays, endOf, isWorkingDay, today } from '../common/company-day.js';
import type { LabelColour, PrismaClient, ReportStatus, ReportTaskGroup } from '../generated/prisma/client.js';
import { SAMPLE_PROJECTS } from './dev-projects.js';

/** DEVELOPMENT SEED DATA. Fictional milestones and labels, with the task numbers that carry them. */
const PLANS: Record<string, { milestones: [name: string, inDays: number, tasks: number[]][]; labels: [name: string, colour: LabelColour, tasks: number[]][] }> = {
  EAT: {
    milestones: [['Beta with ten restaurants', 10, [1, 3, 4, 5, 6]], ['Public launch', 30, [7, 8]]],
    labels: [['Customer facing', 'TEAL', [1, 3, 8]], ['Payments', 'VIOLET', [4]], ['Partner', 'ORANGE', [6, 7]]],
  },
  RIDE: {
    milestones: [['First twenty drivers', 14, [1, 2]]],
    labels: [['Compliance', 'RED', [1]], ['Training', 'BLUE', [3]]],
  },
  BRAND: { milestones: [['Campaign starts', 21, [2, 3]]], labels: [['Photography', 'PINK', [3]]] },
};

interface SampleReport {
  by: string;
  status: ReportStatus;
  summary: string;
  deliverables?: string;
  blockers?: string;
  plans: string;
  comment?: string;
}
const REPORTS: SampleReport[] = [
  { by: 'seun', status: 'SUBMITTED', summary: 'Finished the address form and started on validation.', deliverables: 'Address form ready for review.', plans: 'Finish validation and write its tests.' },
  { by: 'zainab', status: 'SUBMITTED', summary: 'Tested checkout on three phones.', blockers: 'The Android 9 test phone will not charge. I need a replacement.', plans: 'Test the payment button fix.' },
  { by: 'kelechi', status: 'APPROVED', summary: 'Visited four partner restaurants and wrote up their feedback.', deliverables: 'Notes from four visits.', plans: 'Visit three more restaurants.' },
  { by: 'emeka', status: 'CHANGES_REQUESTED', summary: 'Checked documents.', plans: 'More documents.', comment: 'How many applications did you check, and are any stuck?' },
];

/**
 * Adds milestones, labels and daily reports to the fictional projects and
 * people. Does nothing once any exist, or if the sample projects are not there.
 */
export async function seedPlanning(prisma: PrismaClient, emailsOf: (name: string) => string[]): Promise<boolean> {
  if ((await prisma.milestone.count()) + (await prisma.label.count()) + (await prisma.dailyReport.count())) return false;
  const projects = await prisma.project.findMany({
    where: { OR: SAMPLE_PROJECTS.map(({ key, name }) => ({ key, name })) },
    include: { tasks: { select: { id: true, number: true } } },
  });
  if (projects.length !== SAMPLE_PROJECTS.length) return false;
  let day = addDays(today(), -1);
  while (!isWorkingDay(day)) day = addDays(day, -1);

  await prisma.$transaction(
    async (tx) => {
      for (const { id: projectId, key, tasks } of projects) {
        const idsOf = (numbers: number[]) => tasks.filter((t) => numbers.includes(t.number)).map((t) => t.id);
        const plan = PLANS[key]!;
        for (const [name, inDays, numbers] of plan.milestones) {
          const { id } = await tx.milestone.create({ data: { projectId, name, dueDate: addDays(today(), inDays) } });
          await tx.task.updateMany({ where: { id: { in: idsOf(numbers) } }, data: { milestoneId: id } });
        }
        for (const [name, colour, numbers] of plan.labels) {
          const label = await tx.label.create({ data: { projectId, name, colour } });
          await tx.taskLabel.createMany({ data: idsOf(numbers).map((taskId) => ({ taskId, labelId: label.id, projectId })) });
        }
      }
      for (const { by, comment, ...text } of REPORTS) {
        const user = await tx.user.findFirst({
          where: { email: { in: emailsOf(by) } },
          include: {
            profile: true,
            projectMembers: { include: { assignments: { include: { task: { include: { project: true, status: true } } } } } },
          },
        });
        if (!user?.profile) continue;
        const sentAt = new Date(endOf(day).getTime() - 6 * 3_600_000);
        const reviewed = text.status !== 'SUBMITTED';
        const groups: Record<string, ReportTaskGroup> = { ACTIVE: 'IN_PROGRESS', TODO: 'PENDING' };
        await tx.dailyReport.create({
          data: {
            ...text,
            userId: user.id,
            date: day,
            submittedAt: sentAt,
            createdAt: sentAt,
            reviewerId: reviewed ? user.profile.managerId : null,
            reviewedAt: reviewed ? new Date(sentAt.getTime() + 3_600_000) : null,
            comments: comment ? { create: { authorId: user.profile.managerId, body: comment } } : undefined,
            tasks: {
              create: user.projectMembers
                .flatMap((m) => m.assignments.map((a) => a.task))
                .flatMap((t) => {
                  const group = groups[t.status.category];
                  return group ? [{ taskId: t.id, group, ref: `${t.project.key}-${t.number}`, title: t.title, projectName: t.project.name }] : [];
                })
                .map((t, position) => ({ ...t, position })),
            },
          },
        });
      }
    },
    { timeout: 60_000 },
  );
  return true;
}
