import type { Principal } from '../access/decorators.js';
import { endOf, isWorkingDay, today } from '../common/company-day.js';
import type { Prisma } from '../generated/prisma/client.js';
import { agreedLeave } from '../workforce/work-days.js';

const NOBODY = { id: { in: [] as string[] } };

/** People whose reports the caller may read and review: direct reports, and those a role covers. */
export const overseen = (me: Principal): Prisma.UserWhereInput => ({
  id: { not: me.userId },
  OR: [{ profile: { managerId: me.userId } }, me.access.userWhere('report.review', { primary: true })],
});

/**
 * Who owes a report for a day: active staff with a manager to read it, on
 * working days, from their first day, and not while on leave. Whoever asks
 * says whether the day is a public holiday.
 */
export function expected(date: Date, holiday: boolean): Prisma.UserWhereInput {
  if (holiday || !isWorkingDay(date) || date > today()) return NOBODY;
  return {
    status: 'ACTIVE',
    // Half a day off leaves half a day to write about.
    leave: { none: { ...agreedLeave(date), halfDay: false } },
    createdAt: { lt: endOf(date) },
    profile: { managerId: { not: null }, employmentType: { not: 'GUEST' }, OR: [{ startDate: null }, { startDate: { lte: date } }] },
  };
}
