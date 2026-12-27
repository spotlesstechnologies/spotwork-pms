import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { today } from '../common/company-day.js';
import { badRequest, conflict, forbidden, notFound } from '../common/errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import type { AssignScheduleDto, CreateHolidayDto, CreateLeaveTypeDto, SaveScheduleDto, UpdateLeaveTypeDto, WorkforceSetupDto } from './leave.dto.js';
import { toLeaveType } from './leave.service.js';

/** Kinds of leave, holidays and hours of work. They are the same for the whole group. */
@Injectable()
export class WorkforceSetupService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Everyone may read it: it says what they can ask for and when they work. */
  async get(me: Principal): Promise<WorkforceSetupDto> {
    const [types, holidays, schedules] = await Promise.all([
      this.prisma.leaveType.findMany({ orderBy: [{ paid: 'desc' }, { name: 'asc' }] }),
      this.prisma.holiday.findMany({ where: { date: { gte: new Date(Date.UTC(today().getUTCFullYear(), 0, 1)) } }, orderBy: { date: 'asc' } }),
      this.prisma.workSchedule.findMany({ include: { _count: { select: { people: true } } }, orderBy: [{ isDefault: 'desc' }, { name: 'asc' }] }),
    ]);
    return {
      leaveTypes: types.map(toLeaveType),
      holidays: holidays.map(({ id, date, name }) => ({ id, date, name })),
      schedules: schedules.map(({ _count, ...s }) => ({ id: s.id, name: s.name, days: s.days, startMinute: s.startMinute, endMinute: s.endMinute, breakMinutes: s.breakMinutes, isDefault: s.isDefault, people: _count.people })),
      canChange: me.access.isCompanyWide('workforce.manage'),
    };
  }

  addLeaveType(me: Principal, dto: CreateLeaveTypeDto) {
    return this.change(me, 'leave_type.created', async (tx) => ({ id: (await tx.leaveType.create({ data: dto })).id, name: dto.name }));
  }

  updateLeaveType(me: Principal, id: string, { archived, ...dto }: UpdateLeaveTypeDto) {
    return this.change(me, 'leave_type.updated', async (tx) => {
      const { name } = await tx.leaveType.update({ where: { id }, data: { ...dto, ...(archived === undefined ? {} : { archivedAt: archived ? new Date() : null }) } });
      return { id, name };
    });
  }

  addHoliday(me: Principal, { date, name }: CreateHolidayDto) {
    return this.change(me, 'holiday.created', async (tx) => {
      if (await tx.holiday.count({ where: { date: new Date(date) } })) throw conflict('ALREADY_EXISTS', 'That day is a holiday already.');
      return { id: (await tx.holiday.create({ data: { date: new Date(date), name } })).id, date, name };
    });
  }

  /** Days of leave already counted stay as they were. */
  removeHoliday(me: Principal, id: string) {
    return this.change(me, 'holiday.deleted', async (tx) => {
      const { name, date } = await tx.holiday.delete({ where: { id } });
      return { id, name, date: date.toISOString().slice(0, 10) };
    });
  }

  saveSchedule(me: Principal, dto: SaveScheduleDto, id?: string) {
    if (dto.endMinute - dto.startMinute - dto.breakMinutes < 30) throw badRequest('INVALID_TIMES', 'The day must end after it starts, with time to work besides the break.');
    return this.change(me, id ? 'schedule.updated' : 'schedule.created', async (tx) => {
      if (id && !(await tx.workSchedule.count({ where: { id } }))) throw notFound('That schedule');
      // Exactly one is the usual one, once there are any.
      const first = !(await tx.workSchedule.count({ where: { isDefault: true, id: { not: id } } }));
      const isDefault = dto.isDefault || first;
      if (isDefault) await tx.workSchedule.updateMany({ data: { isDefault: false } });
      const data = { ...dto, isDefault, days: [...dto.days].sort() };
      const saved = id ? await tx.workSchedule.update({ where: { id }, data }) : await tx.workSchedule.create({ data });
      return { id: saved.id, name: saved.name };
    });
  }

  async assign(me: Principal, { userId, scheduleId = null }: AssignScheduleDto): Promise<WorkforceSetupDto> {
    await this.prisma.$transaction(async (tx) => {
      if (!(await tx.user.count({ where: { AND: [{ id: userId, profile: { isNot: null } }, me.access.userWhere('workforce.manage', { primary: true })] } }))) throw notFound('That person');
      if (scheduleId && !(await tx.workSchedule.count({ where: { id: scheduleId } }))) throw badRequest('INVALID_SCHEDULE', 'That schedule was not found.');
      await tx.employeeProfile.update({ where: { userId }, data: { scheduleId } });
      await this.audit.record(tx, { action: 'schedule.assigned', resourceType: 'user', resourceId: userId, metadata: { scheduleId } });
    });
    return this.get(me);
  }

  private async change(me: Principal, action: string, work: (tx: Tx) => Promise<Prisma.InputJsonObject & { id: string }>): Promise<WorkforceSetupDto> {
    if (!me.access.isCompanyWide('workforce.manage')) throw forbidden();
    await this.prisma.$transaction(async (tx) => {
      const { id, ...metadata } = await work(tx);
      await this.audit.record(tx, { action, resourceType: action.split('.')[0]!, resourceId: id, metadata });
    });
    return this.get(me);
  }
}
