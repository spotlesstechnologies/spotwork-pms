import { addDays } from '../common/company-day.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Tx } from '../prisma/prisma.service.js';

export interface Hours {
  /** 0 is Sunday. */
  days: number[];
  startMinute: number;
  endMinute: number;
  breakMinutes: number;
}
/** Until HR sets another one. */
const USUAL: Hours = { days: [1, 2, 3, 4, 5], startMinute: 8 * 60, endMinute: 17 * 60, breakMinutes: 60 };
export const minutesPerDay = (h: Hours) => h.endMinute - h.startMinute - h.breakMinutes;

export async function hoursOf(tx: Tx, userId: string): Promise<Hours> {
  const profile = await tx.employeeProfile.findUnique({ where: { userId }, select: { schedule: true } });
  return profile?.schedule ?? usualHours(tx);
}
/** The hours of everyone without their own. */
export const usualHours = async (tx: Tx): Promise<Hours> => (await tx.workSchedule.findFirst({ where: { isDefault: true } })) ?? USUAL;

export async function holidaysIn(tx: Tx, start: Date, end: Date): Promise<Map<number, string>> {
  const rows = await tx.holiday.findMany({ where: { date: { gte: start, lte: end } } });
  return new Map(rows.map((h) => [h.date.getTime(), h.name]));
}

export function* eachDay(start: Date, end: Date) {
  for (let day = start; day <= end; day = addDays(day, 1)) yield day;
}

/** The days someone would work between two dates, without public holidays. */
export async function workDays(tx: Tx, userId: string, start: Date, end: Date): Promise<Date[]> {
  const [hours, holidays] = await Promise.all([hoursOf(tx, userId), holidaysIn(tx, start, end)]);
  return [...eachDay(start, end)].filter((d) => hours.days.includes(d.getUTCDay()) && !holidays.has(d.getTime()));
}

/** Leave that was agreed and not cancelled. */
export const agreedLeave = (start: Date, end = start): Prisma.LeaveWhereInput => ({
  startDate: { lte: end },
  endDate: { gte: start },
  cancelledAt: null,
  request: { status: 'APPROVED' },
});
