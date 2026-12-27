import { randomUUID } from 'node:crypto';
import { conversationKey } from '../chat/channel-access.js';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { SAMPLE_PROJECTS } from './dev-projects.js';

/** DEVELOPMENT SEED DATA. Every conversation here is fictional. */
type Line = [by: string, text: string, minutesAgo: number];
interface Sample {
  channel: Pick<Prisma.ChannelUncheckedCreateInput, 'kind' | 'name' | 'topic' | 'wide' | 'announceOnly' | 'isPrivate'>;
  organisation?: string;
  project?: string;
  managers: string[];
  people: string[];
  lines: Line[];
  /** How many of the last lines are new to these people. */
  unread?: Record<string, number>;
}

const HOUR = 60;
const DAY = 24 * HOUR;
const EVERYONE = ['tunde', 'halima', 'folake', 'ibrahim', 'chidi', 'amara', 'seun', 'zainab', 'kelechi', 'bola', 'emeka', 'yetunde', 'musa'];

const SAMPLES: Sample[] = [
  {
    channel: { kind: 'CHANNEL', name: 'Announcements', topic: 'News for everyone in the company', wide: true, announceOnly: true },
    organisation: 'spotless',
    managers: ['adaeze', 'ngozi'],
    people: EVERYONE,
    lines: [
      ['ngozi', 'The Lagos office opens at 8:00 from Monday. The side gate stays closed.', 3 * DAY],
      ['adaeze', 'Thank you to everyone who helped restaurants through the weekend. We will share what we learned on Friday.', 5 * HOUR],
    ],
    unread: { kelechi: 1, seun: 1 },
  },
  {
    channel: { kind: 'CHANNEL', name: 'SpotEat', topic: 'For everyone at SpotEat' },
    organisation: 'spoteat',
    managers: ['chidi'],
    people: ['amara', 'seun', 'zainab', 'kelechi'],
    lines: [
      ['kelechi', 'Three restaurants asked whether customers can save more than one address.', DAY + 3 * HOUR],
      ['seun', 'They can keep up to ten. It arrives with the next release.', DAY + 2 * HOUR],
      ['kelechi', 'Perfect, I will let them know today.', DAY + 2 * HOUR - 4],
      ['zainab', 'I tested it on two older phones this morning. Both were fine.', 3 * HOUR],
    ],
    unread: { kelechi: 1 },
  },
  {
    channel: { kind: 'CHANNEL', name: SAMPLE_PROJECTS[0]!.name, topic: '', isPrivate: true },
    project: SAMPLE_PROJECTS[0]!.key,
    managers: [],
    people: [],
    lines: [
      ['chidi', 'Payments first this week, please. Everything else can wait until the provider answers.', 7 * HOUR],
      ['amara', 'Agreed. Seun and I will look at the failed attempts after lunch.', 6 * HOUR],
    ],
  },
  {
    channel: { kind: 'DIRECT', isPrivate: true },
    managers: [],
    people: ['chidi', 'kelechi'],
    lines: [
      ['chidi', 'Could you join the restaurant visit on Thursday?', 4 * HOUR],
      ['kelechi', 'Yes. Shall I bring the printed menus?', 4 * HOUR - 6],
      ['chidi', 'Please do, about ten copies.', 2 * HOUR],
    ],
    unread: { kelechi: 1 },
  },
];

/** Does nothing once any channel exists. */
export async function seedChat(prisma: PrismaClient, emails: (name: string) => string[]): Promise<boolean> {
  if (await prisma.channel.count()) return false;
  const find = async (name: string) => (await prisma.user.findFirst({ where: { email: { in: emails(name) } } }))?.id;
  const ids = new Map<string, string>();
  for (const name of ['adaeze', 'ngozi', ...EVERYONE]) {
    const id = await find(name);
    if (id) ids.set(name, id);
  }
  const now = Date.now();
  let added = 0;
  await prisma.$transaction(
    async (tx) => {
      for (const s of SAMPLES) {
        const project = s.project ? await tx.project.findFirst({ where: { key: s.project }, include: { members: true } }) : null;
        const organisation = s.organisation ? await tx.organisation.findUnique({ where: { slug: s.organisation } }) : null;
        const members = project
          ? project.members.map((m) => ({ userId: m.userId, role: m.role === 'MANAGER' ? ('MANAGER' as const) : ('MEMBER' as const) }))
          : [
              ...s.managers.map((n) => ({ userId: ids.get(n), role: 'MANAGER' as const })),
              ...s.people.map((n) => ({ userId: ids.get(n), role: 'MEMBER' as const })),
            ].flatMap(({ userId, role }) => (userId ? [{ userId, role }] : []));
        // Sample people or places that were renamed or removed are left alone.
        if (s.channel.kind === 'CHANNEL' ? !project && !organisation : members.length < 2) continue;
        const lines = s.lines.filter(([by]) => members.some((m) => m.userId === ids.get(by)));
        const channel = await tx.channel.create({
          data: {
            ...s.channel,
            organisationId: project?.organisationId ?? organisation?.id,
            projectId: project?.id,
            directKey: s.channel.kind === 'CHANNEL' ? null : conversationKey(members.map((m) => m.userId)),
            lastSeq: lines.length,
            lastMessageAt: lines.length ? new Date(now - lines.at(-1)![2] * 60_000) : null,
            createdById: members.find((m) => m.role === 'MANAGER')?.userId ?? members[0]?.userId,
            members: {
              create: members.map((m) => {
                const name = [...ids].find(([, id]) => id === m.userId)?.[0] ?? '';
                return { ...m, readSeq: Math.max(0, lines.length - (s.unread?.[name] ?? 0)) };
              }),
            },
          },
        });
        await tx.message.createMany({
          data: lines.map(([by, body, ago], i) => ({ channelId: channel.id, seq: i + 1, clientId: randomUUID(), authorId: ids.get(by), body, createdAt: new Date(now - ago * 60_000) })),
        });
        added++;
      }
    },
    { timeout: 60_000 },
  );
  return added > 0;
}
