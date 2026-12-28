import { bullets, checks, cleanRichText, doc, grid, type RichNode, steps, title, words } from '../common/rich-text.js';
import type { Prisma, PrismaClient, WikiKind } from '../generated/prisma/client.js';
import { BOARD_TEMPLATES } from '../whiteboards/board-items.js';

/** DEVELOPMENT SEED DATA. Invented examples: none of these are rules of any company. */
export async function seedKnowledge(prisma: PrismaClient, emailsOf: (name: string) => string[]): Promise<boolean> {
  if ((await prisma.wikiSpace.count()) + (await prisma.whiteboard.count())) return false;
  const people = await Promise.all(['halima', 'chidi', 'seun', 'amara'].map((name) => prisma.user.findFirst({ where: { email: { in: emailsOf(name) } }, select: { id: true } })));
  const [halima, chidi, seun, amara] = people.map((p) => p?.id);
  const root = await prisma.organisation.findFirst({ where: { slug: 'spotless' } });
  if (!root || !halima || !chidi || !seun || !amara) return false;
  const team = await prisma.team.findFirst({ where: { leadId: amara } });
  const project = await prisma.project.findFirst({ where: { members: { some: { userId: seun } }, archivedAt: null }, orderBy: { createdAt: 'asc' } });
  if (!team || !project) return false;

  const page = async (spaceId: string, by: string, position: number, name: string, kind: WikiKind, content: RichNode, parentId?: string) => {
    const json = content as unknown as Prisma.InputJsonObject;
    const row = await prisma.wikiPage.create({
      data: {
        spaceId, parentId, position, kind, state: 'PUBLISHED', title: name, content: json, publishedTitle: name, publishedContent: json, publishedText: cleanRichText(content).text,
        publishedAt: new Date(), publishedById: by, createdById: by, updatedById: by,
        versions: { create: { number: 1, title: name, content: json, publishedById: by } },
      },
    });
    return row.id;
  };

  const handbook = await prisma.wikiSpace.create({ data: { organisationId: root.id, name: 'Staff handbook', about: 'What everyone needs to know. An invented example.', reviewed: true } });
  const welcome = await page(handbook.id, halima, 0, 'Welcome', 'HANDBOOK', doc(
    words('This is an example of a handbook, made for trying SpotWork out.'),
    title('Your first week'), checks('Meet your team', 'Read the pages beneath this one', 'Write your first daily report'),
    title('Where to ask'), bullets('Your manager, about your work', 'Human Resources, about leave and pay', 'The support channel, about computers'),
  ));
  await page(handbook.id, halima, 0, 'How to ask for leave', 'PROCEDURE', doc(title('Steps'), steps('Open Leave and choose the days.', 'Your manager answers.', 'You are told in SpotWork.'), title('When you are ill'), words('Tell your manager as soon as you can. Then ask for sick leave.')), welcome);
  await page(handbook.id, halima, 1, 'Questions people ask', 'FAQ', doc(title('Can I work from home?', 3), words('Agree on it with your manager.'), title('Who sees my notes?', 3), words('Nobody, until you share one.')), welcome);

  const engineering = await prisma.wikiSpace.create({ data: { organisationId: team.organisationId, departmentId: team.departmentId, name: 'Engineering', about: 'How the systems work and how they are run. An invented example.', writers: { create: [{ userId: seun }, { userId: amara }] } } });
  await page(engineering.id, chidi, 0, 'Releasing', 'TECHNICAL', doc(
    title('Before'), checks('Tests pass', 'Someone has read the change'),
    title('Commands'), { type: 'codeBlock', attrs: { language: 'bash' }, content: [{ type: 'text', text: 'npm test\nnpm run build' }] },
    title('Who to call'), grid(['When', 'Who'], ['By day', 'The team lead'], ['By night', 'Whoever is on call']),
  ));

  const note = (more: { title: string; content: RichNode; kind?: 'MEETING' | 'IDEA'; pinned?: boolean }) =>
    prisma.note.create({ data: { ownerId: seun, ...more, content: more.content as unknown as Prisma.InputJsonObject, text: cleanRichText(more.content).text } });
  await note({ title: 'Questions for Amara', pinned: true, content: doc(checks('Who reviews the payment change?', 'Can the release move to Thursday?')) });
  await note({ title: 'Show the total earlier', kind: 'IDEA', content: doc(words('People leave when the delivery fee appears only on the last page.')) });

  const board = BOARD_TEMPLATES.find((t) => t.key === 'retrospective')!;
  await prisma.whiteboard.create({
    data: { ownerId: amara, title: 'Last sprint, looking back', projectId: project.id, seq: 1, items: { create: board.build().map(({ id, item }) => ({ id, seq: 1, data: item as unknown as Prisma.InputJsonObject })) } },
  });
  return true;
}
