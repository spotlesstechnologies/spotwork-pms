import { addDays, today } from '../common/company-day.js';
import type { CostCategory, PrismaClient, RiskRating, RiskState } from '../generated/prisma/client.js';
import { riskScore } from '../projects/risk-rules.js';
import { SAMPLE_PROJECTS } from './dev-projects.js';

interface SampleRisk {
  title: string;
  effect: string;
  response: string;
  likelihood: RiskRating;
  impact: RiskRating;
  owner: string;
  /** Days from today. */
  review: number;
  state?: RiskState;
}
interface Details {
  /** By task number. */
  checklists: Record<number, [text: string, done: boolean][]>;
  comment?: { task: number; by: string; to: string; text: string };
  risks: SampleRisk[];
  budget: number;
  costs: [category: CostCategory, description: string, amount: number, daysAgo: number][];
}

/** DEVELOPMENT SEED DATA. Every risk, amount and comment here is fictional. */
const DETAILS: Record<string, Details> = {
  EAT: {
    checklists: {
      1: [['Agree the address fields with support', true], ['Keep the last address used', true], ['Let people delete an address', false], ['Check it with a screen reader', false]],
      5: [['Android 9', false], ['Android 10', false], ['A phone with a small screen', false]],
    },
    comment: { task: 1, by: 'chidi', to: 'seun', text: 'can you confirm we keep addresses only while the account is open?' },
    risks: [
      {
        title: 'The payment provider changes its approval rules',
        effect: 'Checkout could not go live until it is approved again.',
        response: 'Chidi speaks to the provider every week. The old checkout stays available.',
        likelihood: 'MEDIUM', impact: 'HIGH', owner: 'chidi', review: 5,
      },
      {
        title: 'Older phones cannot run the new checkout',
        effect: 'Some customers would be unable to order.',
        response: 'Test on three older phones before the beta.',
        likelihood: 'MEDIUM', impact: 'MEDIUM', owner: 'zainab', review: -1,
      },
      {
        title: 'Restaurants do not have time to give feedback',
        effect: 'The beta would start with too few opinions.',
        response: 'Offered shorter visits, and enough restaurants agreed.',
        likelihood: 'LOW', impact: 'MEDIUM', owner: 'kelechi', review: -7, state: 'CLOSED',
      },
    ],
    budget: 4_500_000,
    costs: [
      ['SERVICES', 'Usability sessions, first round', 850_000, 12],
      ['EQUIPMENT', 'Three test phones', 412_500.5, 9],
      ['SOFTWARE', 'Address lookup, first month', 96_000, 4],
    ],
  },
  RIDE: {
    checklists: { 1: [['Driving licence', true], ['Vehicle papers', false], ['Proof of address', false]] },
    risks: [
      {
        title: 'The inspection centre is full in December',
        effect: 'New drivers would wait up to three weeks.',
        response: 'Asking a second centre for its prices.',
        likelihood: 'HIGH', impact: 'LOW', owner: 'bola', review: 10,
      },
    ],
    budget: 2_000_000,
    costs: [['SERVICES', 'Translating the first two videos', 340_000, 6]],
  },
  BRAND: {
    checklists: {},
    risks: [],
    budget: 6_000_000,
    costs: [['MARKETING', 'Photographer, deposit', 1_200_000, 3], ['TRAVEL', 'Site visits in Lagos', 185_000, 2]],
  },
};

/** Does nothing once a project has any of these, or if the sample projects are not there. */
export async function seedDetails(prisma: PrismaClient, emailsOf: (name: string) => string[]): Promise<boolean> {
  if ((await prisma.risk.count()) + (await prisma.projectBudget.count()) + (await prisma.checklistItem.count())) return false;
  const projects = await prisma.project.findMany({
    where: { OR: SAMPLE_PROJECTS.map(({ key, name }) => ({ key, name })) },
    include: { tasks: { select: { id: true, number: true } }, members: { include: { user: { include: { profile: true } } } } },
  });
  if (projects.length !== SAMPLE_PROJECTS.length) return false;

  await prisma.$transaction(
    async (tx) => {
      for (const { id: projectId, key, ownerId, tasks, members } of projects) {
        const d = DETAILS[key]!;
        const taskId = (number: number) => tasks.find((t) => t.number === number)?.id;
        const person = (name: string) => members.find((m) => emailsOf(name).includes(m.user.email))?.user;
        for (const [number, items] of Object.entries(d.checklists)) {
          const id = taskId(Number(number));
          if (!id) continue;
          await tx.checklistItem.createMany({
            data: items.map(([text, done], i) => ({ taskId: id, text, position: i + 1, doneAt: done ? new Date() : null, doneById: done ? ownerId : null })),
          });
        }
        const [task, from, to] = d.comment ? [taskId(d.comment.task), person(d.comment.by), person(d.comment.to)] : [];
        if (d.comment && task && from && to?.profile) {
          const body = `@${to.profile.firstName} ${to.profile.lastName} ${d.comment.text}`;
          await tx.taskComment.create({ data: { taskId: task, authorId: from.id, body, mentions: { create: { userId: to.id } } } });
        }
        for (const { owner, review, state = 'OPEN', ...risk } of d.risks) {
          await tx.risk.create({
            data: {
              ...risk,
              projectId,
              state,
              score: riskScore(risk.likelihood, risk.impact),
              ownerId: person(owner)?.id,
              raisedById: ownerId,
              reviewDate: addDays(today(), review),
              closedAt: state === 'OPEN' ? null : new Date(),
            },
          });
        }
        await tx.projectBudget.create({
          data: {
            projectId,
            amount: d.budget,
            costs: {
              create: d.costs.map(([category, description, amount, ago]) => ({ category, description, amount, spentOn: addDays(today(), -ago), recordedById: ownerId })),
            },
          },
        });
      }
    },
    { timeout: 60_000 },
  );
  return true;
}
