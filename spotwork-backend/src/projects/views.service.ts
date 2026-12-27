import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { conflict, notFound } from '../common/errors.js';
import type { SavedView } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { visibleProjects } from './project-access.js';
import type { SavedViewDto, SavedViewListDto, SaveViewDto, UpdateViewDto, ViewSettingsDto } from './views.dto.js';

const MOST = 50;

/** Saved lists hold choices, never tasks, so opening one shows only what the reader may see at that moment. */
@Injectable()
export class ViewsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(me: Principal): Promise<SavedViewListDto> {
    const rows = await this.prisma.savedView.findMany({
      where: { userId: me.userId, OR: [{ projectId: null }, { project: visibleProjects(me) }] },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return { items: rows.map(toView), total: rows.length };
  }

  async save(me: Principal, { name, projectId = null, settings }: SaveViewDto): Promise<SavedViewDto> {
    if (projectId && !(await this.prisma.project.count({ where: { AND: [{ id: projectId }, visibleProjects(me)] } }))) throw notFound('That project');
    if ((await this.prisma.savedView.count({ where: { userId: me.userId } })) >= MOST) throw conflict('TOO_MANY_VIEWS', `You can keep up to ${MOST} views. Delete one first.`);
    await this.assertFree(me, name, projectId);
    return toView(await this.prisma.savedView.create({ data: { userId: me.userId, name, projectId, settings: { ...settings } } }));
  }

  async update(me: Principal, id: string, { name, settings }: UpdateViewDto): Promise<SavedViewDto> {
    const found = await this.prisma.savedView.findFirst({ where: { id, userId: me.userId } });
    if (!found) throw notFound('That view');
    if (name) await this.assertFree(me, name, found.projectId, id);
    return toView(await this.prisma.savedView.update({ where: { id }, data: { name, settings: settings && { ...settings } } }));
  }

  async remove(me: Principal, id: string): Promise<void> {
    const { count } = await this.prisma.savedView.deleteMany({ where: { id, userId: me.userId } });
    if (!count) throw notFound('That view');
  }

  private async assertFree(me: Principal, name: string, projectId: string | null, except?: string) {
    const taken = await this.prisma.savedView.count({ where: { userId: me.userId, projectId, name: { equals: name, mode: 'insensitive' }, id: { not: except } } });
    if (taken) throw conflict('ALREADY_EXISTS', 'You already have a view with that name.');
  }
}

const toView = (v: SavedView): SavedViewDto => ({ id: v.id, name: v.name, projectId: v.projectId, settings: v.settings as ViewSettingsDto });
