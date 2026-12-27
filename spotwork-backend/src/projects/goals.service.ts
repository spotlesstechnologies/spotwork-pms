import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { badRequest, conflict, notFound } from '../common/errors.js';
import type { Tx } from '../prisma/prisma.service.js';
import type { CreateEpicDto, CreateReleaseDto, UpdateEpicDto, UpdateReleaseDto } from './goals.dto.js';
import { PlanChange } from './plan-change.js';
import { toDate } from './projects.service.js';
import { openTask } from './workflow.js';

/** Epics group tasks by goal, and releases by the version they go out in. */
@Injectable()
export class GoalsService {
  constructor(private readonly plan: PlanChange) {}

  async createEpic(me: Principal, projectId: string, dto: CreateEpicDto): Promise<void> {
    await this.plan.run(me, projectId, 'project.epic_created', async (tx) => {
      await this.plan.assertFree(tx.epic, projectId, dto.name);
      await tx.epic.create({ data: { ...dto, projectId } });
      return { name: dto.name };
    });
  }

  async updateEpic(me: Principal, projectId: string, id: string, { completed, ...dto }: UpdateEpicDto): Promise<void> {
    await this.plan.run(me, projectId, 'project.epic_updated', async (tx) => {
      const found = await this.epic(tx, projectId, id);
      if (dto.name) await this.plan.assertFree(tx.epic, projectId, dto.name, id);
      await tx.epic.update({
        where: { id },
        data: { ...dto, ...(completed === undefined ? {} : { completedAt: completed ? (found.completedAt ?? new Date()) : null }) },
      });
      const { description, ...changes } = { completed, ...dto };
      return {
        name: found.name,
        changes: { ...(changes.name === undefined ? {} : { name: changes.name }), ...(completed === undefined ? {} : { completed }), ...(description === undefined ? {} : { description: 'changed' }) },
      };
    });
  }

  /** Its tasks stay in the project, without an epic. */
  async deleteEpic(me: Principal, projectId: string, id: string): Promise<void> {
    await this.plan.run(me, projectId, 'project.epic_deleted', async (tx) => {
      const { name } = await this.epic(tx, projectId, id);
      const { count } = await tx.task.updateMany({ where: { epicId: id }, data: { epicId: null } });
      await tx.epic.delete({ where: { id } });
      return { name, tasks: count };
    });
  }

  async createRelease(me: Principal, projectId: string, { targetDate, ...dto }: CreateReleaseDto): Promise<void> {
    await this.plan.run(me, projectId, 'project.release_created', async (tx) => {
      await this.plan.assertFree(tx.release, projectId, dto.name);
      await tx.release.create({ data: { ...dto, targetDate: toDate(targetDate), projectId } });
      return { name: dto.name, targetDate: targetDate ?? null };
    });
  }

  async updateRelease(me: Principal, projectId: string, id: string, { notes, ...dto }: UpdateReleaseDto): Promise<void> {
    await this.plan.run(me, projectId, 'project.release_updated', async (tx) => {
      const found = await this.release(tx, projectId, id);
      if (found.releasedAt && (dto.name !== undefined || dto.targetDate !== undefined)) {
        throw conflict('RELEASED', `${found.name} is out, so only its notes can change.`);
      }
      if (dto.name) await this.plan.assertFree(tx.release, projectId, dto.name, id);
      const { targetDate, ...data } = dto;
      await tx.release.update({ where: { id }, data: { ...data, notes, ...(targetDate === undefined ? {} : { targetDate: toDate(targetDate) }) } });
      return { name: found.name, changes: { ...dto, ...(notes === undefined ? {} : { notes: 'changed' }) } };
    });
  }

  /** Marks it as out. From then on the tasks in it are a record of what it held. */
  async publish(me: Principal, projectId: string, id: string, moveToReleaseId: string | null = null): Promise<void> {
    await this.plan.run(me, projectId, 'project.released', async (tx) => {
      const found = await this.release(tx, projectId, id);
      if (found.releasedAt) throw conflict('RELEASED', `${found.name} is already out.`);
      const target = moveToReleaseId ? await tx.release.findFirst({ where: { id: moveToReleaseId, projectId, releasedAt: null } }) : null;
      if (moveToReleaseId && (!target || target.id === id)) {
        throw badRequest('INVALID_RELEASE', 'Open tasks can go to another release of this project that is not out yet.');
      }
      const finished = await tx.task.count({ where: { releaseId: id, status: { category: 'DONE' } } });
      if (!finished) throw conflict('EMPTY_RELEASE', 'Nothing in this release is finished yet.');
      const open = await tx.task.findMany({ where: { releaseId: id, ...openTask }, select: { id: true } });
      const ids = open.map((t) => t.id);
      await tx.task.updateMany({ where: { id: { in: ids } }, data: { releaseId: target?.id ?? null } });
      await tx.taskActivity.createMany({
        data: ids.map((taskId) => ({ taskId, actorId: me.userId, field: 'release', from: found.name, to: target?.name ?? null })),
      });
      await tx.release.update({ where: { id }, data: { releasedAt: new Date() } });
      return { name: found.name, finished, open: ids.length, movedTo: target?.name ?? null };
    });
  }

  /** Only before it is out. Its tasks stay in the project. */
  async deleteRelease(me: Principal, projectId: string, id: string): Promise<void> {
    await this.plan.run(me, projectId, 'project.release_deleted', async (tx) => {
      const found = await this.release(tx, projectId, id);
      if (found.releasedAt) throw conflict('RELEASED', `${found.name} is out. It is part of the record and cannot be deleted.`);
      const { count } = await tx.task.updateMany({ where: { releaseId: id }, data: { releaseId: null } });
      await tx.release.delete({ where: { id } });
      return { name: found.name, tasks: count };
    });
  }

  private async epic(tx: Tx, projectId: string, id: string) {
    const found = await tx.epic.findFirst({ where: { id, projectId } });
    if (!found) throw notFound('That epic');
    return found;
  }

  private async release(tx: Tx, projectId: string, id: string) {
    const found = await tx.release.findFirst({ where: { id, projectId } });
    if (!found) throw notFound('That release');
    return found;
  }
}
