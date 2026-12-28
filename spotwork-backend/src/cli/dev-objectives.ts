import type { PrismaClient } from '../generated/prisma/client.js';
import { addDays, today } from '../common/company-day.js';

/** DEVELOPMENT SEED DATA. Invented goals, for the sample staff only. */
export async function seedObjectives(prisma: PrismaClient, emailsOf: (name: string) => string[]): Promise<boolean> {
  if ((await prisma.objective.count()) + (await prisma.kpi.count())) return false;
  const [root, eat, people] = await Promise.all([
    prisma.organisation.findFirst({ where: { slug: 'spotless' } }),
    prisma.organisation.findFirst({ where: { slug: 'spoteat' } }),
    Promise.all(['adaeze', 'chidi', 'seun'].map((name) => prisma.user.findFirst({ where: { email: { in: emailsOf(name) } }, include: { memberships: { where: { isPrimary: true } } } }))),
  ]);
  const [adaeze, chidi, seun] = people;
  const department = chidi?.memberships[0]?.departmentId;
  if (!root || !eat || !adaeze || !chidi || !seun || !department) return false;
  const dates = { startDate: addDays(today(), -45), endDate: addDays(today(), 45) };
  const company = await prisma.objective.create({
    data: {
      ...dates,
      level: 'COMPANY',
      organisationId: root.id,
      ownerId: adaeze.id,
      title: 'Customers can count on every SpotWork brand',
      why: 'Sample goal. People come back when an order arrives as promised.',
      keyResults: { create: [{ position: 0, name: 'Orders delivered on time', unit: '%', start: 82, target: 95, current: 88 }, { position: 1, name: 'Complaints in a week', unit: 'complaints', start: 60, target: 20, current: 45 }] },
    },
  });
  await prisma.objective.create({
    data: {
      ...dates,
      level: 'DEPARTMENT',
      organisationId: chidi.memberships[0]!.organisationId,
      departmentId: department,
      ownerId: chidi.id,
      parentId: company.id,
      title: 'A checkout that never loses an order',
      keyResults: { create: [{ position: 0, name: 'Orders lost at checkout', unit: 'a day', start: 14, target: 2, current: 9 }] },
    },
  });
  await prisma.objective.create({
    data: {
      ...dates,
      level: 'PERSON',
      organisationId: seun.memberships[0]!.organisationId,
      personId: seun.id,
      ownerId: seun.id,
      title: 'Learn to run a release on my own',
      keyResults: { create: [{ position: 0, name: 'Releases I led', unit: 'releases', start: 0, target: 3, current: 1 }] },
    },
  });
  await prisma.kpi.createMany({
    data: [
      { level: 'COMPANY', organisationId: root.id, ownerId: adaeze.id, name: 'Work finished on time', about: 'Across all brands.', unit: '%', cadence: 'WEEKLY', target: 85, lowerIsBetter: false, metric: 'ON_TIME_RATE' },
      { level: 'DEPARTMENT', organisationId: chidi.memberships[0]!.organisationId, departmentId: department, ownerId: chidi.id, name: 'Checkout errors', about: 'Counted by hand from the error log.', unit: 'errors', cadence: 'WEEKLY', target: 10, lowerIsBetter: true },
    ],
  });
  return true;
}
