import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { conflict, notFound } from '../common/errors.js';
import type { PageQuery } from '../common/pagination.dto.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { visibleProjects } from './project-access.js';
import type { MentionPageDto, TaskDto, UpdateChecklistItemDto } from './tasks.dto.js';
import { TasksService } from './tasks.service.js';

const MAX_ITEMS = 100;

/** Checklists inside tasks, the comments that name someone, and who follows a task. */
@Injectable()
export class TaskNotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tasks: TasksService,
  ) {}

  async addItem(me: Principal, taskId: string, text: string): Promise<TaskDto> {
    await this.prisma.$transaction(async (tx) => {
      await this.tasks.open(tx, me, taskId);
      const { _max, _count } = await tx.checklistItem.aggregate({ where: { taskId }, _max: { position: true }, _count: true });
      if (_count >= MAX_ITEMS) throw conflict('CHECKLIST_FULL', `A checklist holds ${MAX_ITEMS} items. Use subtasks for larger work.`);
      await tx.checklistItem.create({ data: { taskId, text, position: (_max.position ?? 0) + 1 } });
      await this.tasks.log(tx, me, taskId, [{ field: 'checklist', to: text }]);
    });
    return this.tasks.get(me, taskId);
  }

  async updateItem(me: Principal, taskId: string, id: string, { text, done }: UpdateChecklistItemDto): Promise<TaskDto> {
    await this.prisma.$transaction(async (tx) => {
      await this.tasks.open(tx, me, taskId);
      const item = await tx.checklistItem.findFirst({ where: { id, taskId } });
      if (!item) throw notFound('That checklist item');
      const renamed = text !== undefined && text !== item.text;
      const turned = done !== undefined && done !== (item.doneAt !== null);
      await tx.checklistItem.update({
        where: { id },
        data: { text, ...(turned ? { doneAt: done ? new Date() : null, doneById: done ? me.userId : null } : {}) },
      });
      await this.tasks.log(tx, me, taskId, [
        ...(renamed ? [{ field: 'checklist', from: item.text, to: text }] : []),
        ...(turned ? [{ field: done ? 'checklistDone' : 'checklistReopened', to: text ?? item.text }] : []),
      ]);
    });
    return this.tasks.get(me, taskId);
  }

  async removeItem(me: Principal, taskId: string, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.tasks.open(tx, me, taskId);
      const item = await tx.checklistItem.findFirst({ where: { id, taskId } });
      if (!item) throw notFound('That checklist item');
      await tx.checklistItem.delete({ where: { id } });
      await this.tasks.log(tx, me, taskId, [{ field: 'checklist', from: item.text }]);
    });
  }

  /** Anyone who can see a task may follow it, even when it can no longer change. */
  async watch(me: Principal, taskId: string): Promise<TaskDto> {
    await this.assertVisible(me, taskId);
    const row = { taskId, userId: me.userId };
    await this.prisma.taskWatcher.createMany({ data: [row], skipDuplicates: true });
    return this.tasks.get(me, taskId);
  }

  async unwatch(me: Principal, taskId: string): Promise<void> {
    await this.assertVisible(me, taskId);
    await this.prisma.taskWatcher.deleteMany({ where: { taskId, userId: me.userId } });
  }

  async mentions(me: Principal, { page, pageSize }: PageQuery): Promise<MentionPageDto> {
    const where: Prisma.CommentMentionWhereInput = { userId: me.userId, comment: { task: { project: visibleProjects(me) } } };
    const [total, unseen, rows] = await Promise.all([
      this.prisma.commentMention.count({ where }),
      this.prisma.commentMention.count({ where: { ...where, seenAt: null } }),
      this.prisma.commentMention.findMany({
        where,
        include: { comment: { include: { author: personRefSelect, task: { include: { project: { select: { key: true, name: true } } } } } } },
        orderBy: { commentId: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return {
      items: rows.map(({ comment: { task, ...c }, seenAt }) => ({
        commentId: c.id,
        excerpt: c.body.slice(0, 200),
        author: toPersonRef(c.author),
        createdAt: c.createdAt,
        seen: seenAt !== null,
        taskRef: `${task.project.key}-${task.number}`,
        taskTitle: task.title,
        projectName: task.project.name,
      })),
      total,
      unseen,
      page,
      pageSize,
    };
  }

  async markSeen(me: Principal, taskId: string): Promise<void> {
    await this.assertVisible(me, taskId);
    await this.prisma.commentMention.updateMany({ where: { userId: me.userId, seenAt: null, comment: { taskId } }, data: { seenAt: new Date() } });
  }

  private async assertVisible(me: Principal, id: string) {
    if (!(await this.prisma.task.count({ where: { id, project: visibleProjects(me) } }))) throw notFound('That task');
  }
}
