import { randomUUID } from 'node:crypto';
import { addDays, DAY, today } from '../common/company-day.js';
import { conflict } from '../common/errors.js';
import type { LabelColour, StatusCategory, TaskPriority, TaskType } from '../generated/prisma/client.js';
import type { Tx } from '../prisma/prisma.service.js';

const MAX_TASKS = 500;

/**
 * What a template keeps of a project. Rows point at each other by their place in
 * these lists, and dates are days after the project's first. It never holds
 * people, comments, costs, risks or sprints.
 */
export interface TemplateContent {
  version: 1;
  statuses: { name: string; category: StatusCategory; next: number[] }[];
  labels: { name: string; colour: LabelColour }[];
  epics: { name: string; description: string }[];
  milestones: { name: string; description: string; day: number }[];
  /** Main tasks come before their subtasks. */
  tasks: {
    title: string;
    description: string;
    type: TaskType;
    priority: TaskPriority;
    points: number | null;
    estimateHours: number | null;
    startDay: number | null;
    dueDay: number | null;
    parent: number | null;
    epic: number | null;
    milestone: number | null;
    labels: number[];
    waitsFor: number[];
    checklist: string[];
  }[];
}

/** Call it while holding the project's lock. */
export async function capture(tx: Tx, projectId: string, withTasks: boolean): Promise<TemplateContent> {
  const project = await tx.project.findUniqueOrThrow({
    where: { id: projectId },
    include: {
      statuses: { include: { next: true }, orderBy: { position: 'asc' } },
      labels: { orderBy: { name: 'asc' } },
      epics: { orderBy: { id: 'asc' } },
      milestones: { orderBy: [{ dueDate: 'asc' }, { id: 'asc' }] },
    },
  });
  const rows = withTasks
    ? await tx.task.findMany({
        // Cancelled work was a mistake, and repeating tasks would come back twice.
        where: { projectId, recurringId: null, status: { category: { not: 'CANCELLED' } }, OR: [{ parentId: null }, { parent: { recurringId: null, status: { category: { not: 'CANCELLED' } } } }] },
        include: { labels: true, blockedBy: true, checklist: { orderBy: [{ position: 'asc' }, { id: 'asc' }] } },
        orderBy: { number: 'asc' },
        take: MAX_TASKS + 1,
      })
    : [];
  if (rows.length > MAX_TASKS) throw conflict('TEMPLATE_TOO_LARGE', `A template holds up to ${MAX_TASKS} tasks. Save it without tasks instead.`);
  const tasks = [...rows.filter((t) => !t.parentId), ...rows.filter((t) => t.parentId)];

  const dates = [...project.milestones.map((m) => m.dueDate), ...tasks.flatMap((t) => [t.startDate, t.dueDate])].filter((d) => d !== null);
  const first = project.startDate ?? dates.sort((a, b) => a.getTime() - b.getTime())[0] ?? today();
  const day = (date: Date) => Math.round((date.getTime() - first.getTime()) / DAY);
  const place = (list: { id: string }[]) => {
    const at = new Map(list.map((x, i) => [x.id, i]));
    return (id: string | null) => (id === null ? null : (at.get(id) ?? null));
  };
  const [statusAt, labelAt, epicAt, milestoneAt, taskAt] = [place(project.statuses), place(project.labels), place(project.epics), place(project.milestones), place(tasks)];
  const known = (ids: (number | null)[]) => ids.filter((i) => i !== null);
  return {
    version: 1,
    statuses: project.statuses.map((s) => ({ name: s.name, category: s.category, next: known(s.next.map((n) => statusAt(n.toId))) })),
    labels: project.labels.map(({ name, colour }) => ({ name, colour })),
    epics: project.epics.map(({ name, description }) => ({ name, description })),
    milestones: project.milestones.map((m) => ({ name: m.name, description: m.description, day: day(m.dueDate) })),
    tasks: tasks.map((t) => ({
      title: t.title,
      description: t.description,
      type: t.type,
      priority: t.priority,
      points: t.points,
      estimateHours: t.estimateHours?.toNumber() ?? null,
      startDay: t.startDate && day(t.startDate),
      dueDay: t.dueDate && day(t.dueDate),
      parent: taskAt(t.parentId),
      epic: epicAt(t.epicId),
      milestone: milestoneAt(t.milestoneId),
      labels: known(t.labels.map((l) => labelAt(l.labelId))),
      waitsFor: known(t.blockedBy.map((d) => taskAt(d.blockerId))),
      checklist: t.checklist.map((i) => i.text),
    })),
  };
}

/** Fills a project that has just been created. */
export async function unfold(tx: Tx, projectId: string, c: TemplateContent, start: Date, creatorId: string): Promise<void> {
  const ids = (list: unknown[]) => list.map(() => randomUUID() as string);
  const [statuses, labels, epics, milestones, tasks] = [ids(c.statuses), ids(c.labels), ids(c.epics), ids(c.milestones), ids(c.tasks)];
  const at = (list: string[], i: number | null) => (i === null ? null : (list[i] ?? null));
  const on = (day: number | null) => (day === null ? null : addDays(start, day));

  await tx.workflowStatus.createMany({ data: c.statuses.map(({ name, category }, i) => ({ id: statuses[i]!, projectId, name, category, position: i })) });
  await tx.workflowTransition.createMany({ data: c.statuses.flatMap((s, i) => s.next.map((n) => ({ fromId: statuses[i]!, toId: statuses[n]! }))) });
  await tx.label.createMany({ data: c.labels.map((l, i) => ({ ...l, id: labels[i]!, projectId })) });
  // One moment apart, so they keep their order.
  await tx.epic.createMany({ data: c.epics.map((e, i) => ({ ...e, id: epics[i]!, projectId, createdAt: new Date(Date.now() + i) })) });
  await tx.milestone.createMany({ data: c.milestones.map(({ day, ...m }, i) => ({ ...m, id: milestones[i]!, projectId, dueDate: addDays(start, day) })) });
  if (!c.tasks.length) return;

  const statusId = statuses[c.statuses.findIndex((s) => s.category === 'TODO')]!;
  await tx.task.createMany({
    data: c.tasks.map((t, i) => ({
      id: tasks[i]!,
      projectId,
      number: i + 1,
      position: i + 1,
      rank: i + 1,
      statusId,
      creatorId,
      title: t.title,
      description: t.description,
      type: t.type,
      priority: t.priority,
      points: t.points,
      estimateHours: t.estimateHours,
      startDate: on(t.startDay),
      dueDate: on(t.dueDay),
      parentId: at(tasks, t.parent),
      epicId: at(epics, t.epic),
      milestoneId: at(milestones, t.milestone),
    })),
  });
  await tx.taskLabel.createMany({ data: c.tasks.flatMap((t, i) => t.labels.map((l) => ({ taskId: tasks[i]!, labelId: labels[l]!, projectId }))) });
  await tx.taskDependency.createMany({ data: c.tasks.flatMap((t, i) => t.waitsFor.map((b) => ({ blockerId: tasks[b]!, blockedId: tasks[i]!, projectId }))) });
  await tx.checklistItem.createMany({ data: c.tasks.flatMap((t, i) => t.checklist.map((text, n) => ({ taskId: tasks[i]!, text, position: n + 1 }))) });
  await tx.taskActivity.createMany({ data: tasks.map((taskId) => ({ taskId, actorId: creatorId, field: 'created' })) });
  await tx.project.update({ where: { id: projectId }, data: { nextTaskNumber: c.tasks.length + 1 } });
}
