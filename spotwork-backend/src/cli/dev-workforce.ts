import { today } from '../common/company-day.js';
import type { PrismaClient } from '../generated/prisma/client.js';

/** DEVELOPMENT SEED DATA. The days are examples, not advice on the law; HR sets the real ones. */
const LEAVE = [
  { name: 'Annual leave', paid: true, daysPerYear: 20 },
  { name: 'Sick leave', paid: true, daysPerYear: 12 },
  { name: 'Unpaid leave', paid: false, daysPerYear: null },
];
/** Fixed dates only, and still to come, because the sample reports are about days before. Those that follow the moon are announced each year. */
const HOLIDAYS = [['01-01', "New Year's Day"], ['05-01', "Workers' Day"], ['06-12', 'Democracy Day'], ['10-01', 'Independence Day'], ['12-25', 'Christmas Day'], ['12-26', 'Boxing Day']] as const;

/** Does nothing once any kind of leave exists. */
export async function seedWorkforce(prisma: PrismaClient): Promise<boolean> {
  if ((await prisma.leaveType.count()) + (await prisma.holiday.count()) + (await prisma.workSchedule.count())) return false;
  const year = new Date().getUTCFullYear();
  await prisma.$transaction([
    prisma.leaveType.createMany({ data: LEAVE }),
    prisma.holiday.createMany({ data: [year, year + 1].flatMap((y) => HOLIDAYS.map(([day, name]) => ({ date: new Date(`${y}-${day}`), name }))).filter((h) => h.date > today()) }),
    prisma.workSchedule.create({ data: { name: 'Office hours', days: [1, 2, 3, 4, 5], startMinute: 480, endMinute: 1020, breakMinutes: 60, isDefault: true } }),
  ]);
  return true;
}
