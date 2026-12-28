import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { conflict, notFound } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ReportSettingsDto, SavedReportDto, SavedReportListDto, SaveReportDto, UpdateReportDto } from './analytics.dto.js';

const MOST = 100;
const include = { owner: personRefSelect } satisfies Prisma.SavedReportInclude;

/** Keeps what to show, never the figures. Those are worked out for whoever opens it. */
@Injectable()
export class SavedReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(me: Principal): Promise<SavedReportListDto> {
    const rows = await this.prisma.savedReport.findMany({ where: { OR: [{ ownerId: me.userId }, { shared: true }] }, include, orderBy: [{ name: 'asc' }, { id: 'asc' }], take: 500 });
    return { items: rows.map((r) => toDto(me, r)), total: rows.length };
  }

  async save(me: Principal, { settings, ...dto }: SaveReportDto): Promise<SavedReportDto> {
    if ((await this.prisma.savedReport.count({ where: { ownerId: me.userId } })) >= MOST) throw conflict('TOO_MANY', `You can keep up to ${MOST} reports.`);
    return toDto(me, await this.prisma.savedReport.create({ data: { ...dto, settings: plain(settings), ownerId: me.userId }, include }));
  }

  async update(me: Principal, id: string, { settings, ...dto }: UpdateReportDto): Promise<SavedReportDto> {
    await this.own(me, id);
    return toDto(me, await this.prisma.savedReport.update({ where: { id }, data: { ...dto, ...(settings ? { settings: plain(settings) } : {}) }, include }));
  }

  async remove(me: Principal, id: string): Promise<void> {
    await this.own(me, id);
    await this.prisma.savedReport.delete({ where: { id } });
  }

  private async own(me: Principal, id: string) {
    if (!(await this.prisma.savedReport.count({ where: { id, ownerId: me.userId } }))) throw notFound('That report');
  }
}

/** Checked by the API already; kept without the class around it. */
const plain = (settings: ReportSettingsDto) => ({ ...settings }) as unknown as Prisma.InputJsonObject;
const toDto = (me: Principal, r: Prisma.SavedReportGetPayload<{ include: typeof include }>): SavedReportDto => ({
  id: r.id,
  name: r.name,
  settings: r.settings as unknown as ReportSettingsDto,
  shared: r.shared,
  owner: toPersonRef(r.owner),
  canEdit: r.ownerId === me.userId,
});
