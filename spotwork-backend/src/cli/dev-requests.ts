import type { ApproverRule, PrismaClient } from '../generated/prisma/client.js';

type Stage = [name: string, rule: ApproverRule, person?: string];
interface Kind {
  name: string;
  description: string;
  needsAmount?: boolean;
  confidential?: boolean;
  stages: Stage[];
}
/** DEVELOPMENT SEED DATA. Real companies set up their own kinds in the administration portal. */
const KINDS: Kind[] = [
  { name: 'Expense', description: 'Money already spent for work. Add the receipt.', needsAmount: true, stages: [['Line manager', 'LINE_MANAGER'], ['Operations', 'PERSON', 'ngozi']] },
  { name: 'Purchase', description: 'Something to buy, before it is ordered. Add the quote.', needsAmount: true, stages: [['Line manager', 'LINE_MANAGER'], ['Operations', 'PERSON', 'ngozi'], ['Final approval', 'PERSON', 'adaeze']] },
  { name: 'Equipment', description: 'A computer, phone or other tool for work.', stages: [['Line manager', 'LINE_MANAGER'], ['Platform', 'PERSON', 'tunde']] },
  { name: 'IT support', description: 'Access, or something that does not work.', stages: [['Platform', 'PERSON', 'tunde']] },
  { name: 'HR', description: 'Letters, records and private matters. Only HR reads it.', confidential: true, stages: [['Human Resources', 'PERSON', 'halima']] },
  { name: 'Work approval', description: 'A finished design, development or test result, before it moves on.', stages: [['Department head', 'DEPARTMENT_HEAD']] },
  { name: 'Document approval', description: 'A document that needs agreement before it is used.', stages: [['Line manager', 'LINE_MANAGER'], ['Department head', 'DEPARTMENT_HEAD']] },
  { name: 'Release approval', description: 'Agreement that a release may go out.', stages: [['Department head', 'DEPARTMENT_HEAD'], ['Operations', 'PERSON', 'ngozi']] },
];

/** Does nothing once any kind of request exists, or without the sample staff. */
export async function seedRequests(prisma: PrismaClient, emailsOf: (name: string) => string[]): Promise<boolean> {
  if (await prisma.requestType.count()) return false;
  const root = await prisma.organisation.findFirst({ where: { slug: 'spotless' } });
  const names = ['ngozi', 'adaeze', 'tunde', 'halima'];
  const users = new Map<string, string>();
  for (const name of names) {
    const user = await prisma.user.findFirst({ where: { email: { in: emailsOf(name) } } });
    if (user) users.set(name, user.id);
  }
  if (!root || users.size !== names.length) return false;
  for (const { stages, ...kind } of KINDS) {
    await prisma.requestType.create({
      data: { ...kind, organisationId: root.id, stages: { create: stages.map(([name, rule, person], position) => ({ name, rule, position, approverId: person ? users.get(person) : null })) } },
    });
  }
  return true;
}
