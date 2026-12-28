import { z } from 'zod';
import type { Principal } from '../access/decorators.js';
import type { ChannelsService } from '../chat/channels.service.js';
import type { MessagesService } from '../chat/messages.service.js';
import { addDays, today } from '../common/company-day.js';
import { badRequest } from '../common/errors.js';
import { cleanRichText } from '../common/rich-text.js';
import type { EventsService } from '../events/events.service.js';
import type { KnowledgeService } from '../knowledge/knowledge.service.js';
import type { NotesService } from '../notes/notes.service.js';
import type { ProjectsService } from '../projects/projects.service.js';
import { TASK_STATES, type TaskCardDto } from '../projects/tasks.dto.js';
import type { RisksService } from '../projects/risks.service.js';
import type { TasksService } from '../projects/tasks.service.js';
import type { UpdatesService } from '../projects/updates.service.js';
import type { ReportsService } from '../reports/reports.service.js';
import { type Proposal, proposals } from './proposals.js';

export interface Sources {
  projects: ProjectsService;
  tasks: TasksService;
  risks: RisksService;
  updates: UpdatesService;
  events: EventsService;
  reports: ReportsService;
  knowledge: KnowledgeService;
  notes: NotesService;
  channels: ChannelsService;
  messages: MessagesService;
}
export interface Doing {
  me: Principal;
  from: Sources;
  /** Puts a suggestion in front of the person. Changes nothing by itself. */
  propose: (proposal: Proposal) => Promise<string>;
}
export interface Tool {
  name: string;
  description: string;
  /** What the person sees while it runs. */
  doing: string;
  input: z.ZodType;
  run: (doing: Doing, input: never) => Promise<unknown>;
}

const LONGEST = 20_000;
const cut = (text: string, most = LONGEST) => (text.length > most ? `${text.slice(0, most)}\n[Cut here. The rest was left out because it is long.]` : text);
const name = (p: { firstName: string; lastName: string } | null) => (p ? `${p.firstName} ${p.lastName}` : null);
const day = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;
const card = (t: TaskCardDto) => ({
  ref: t.ref,
  title: t.title,
  project: t.project.name,
  status: t.status.name,
  priority: t.priority,
  due: day(t.dueDate),
  overdue: t.overdue,
  waitsForAnother: t.waiting,
  assignees: t.assignees.map(name),
});
const id = z.string().uuid();
const tool = <T extends z.ZodType>(t: { name: string; description: string; doing: string; input: T; run: (doing: Doing, input: z.infer<T>) => Promise<unknown> }): Tool => t;

/**
 * Everything the assistant can do. Each asks the same service as the screens do,
 * as the person who is asking, so it finds nothing that they could not open.
 *
 * Leave, attendance, reviews, feedback, requests and answers to forms are left
 * out on purpose: the assistant has no part in decisions about people.
 */
export const TOOLS: Tool[] = [
  tool({
    name: 'search',
    description: 'Finds projects, tasks and knowledge base pages by words in them. Use it when you do not know an id or a reference yet. For chat messages use search_messages.',
    doing: 'Searching SpotWork',
    input: z.object({ words: z.string().min(2).max(200) }),
    run: async ({ me, from }, { words }) => {
      const q = { search: words, page: 1, pageSize: 10 };
      const [projects, tasks, pages] = await Promise.all([from.projects.list(me, q), from.tasks.list(me, q), from.knowledge.search(me, q)]);
      return {
        projects: projects.items.map((p) => ({ id: p.id, key: p.key, name: p.name, status: p.status })),
        tasks: tasks.items.map(card),
        pages: pages.items.map((p) => ({ id: p.id, title: p.title, space: p.spaceName, excerpt: p.excerpt })),
        found: { projects: projects.total, tasks: tasks.total, pages: pages.total },
      };
    },
  }),
  tool({
    name: 'list_projects',
    description: 'Lists the projects the person can open, with status, health, dates and how many tasks are open, done and overdue.',
    doing: 'Looking at projects',
    input: z.object({ page: z.number().int().min(1).max(100).default(1) }),
    run: async ({ me, from }, { page }) => {
      const { items, total } = await from.projects.list(me, { page, pageSize: 50 });
      return { total, projects: items.map((p) => ({ id: p.id, key: p.key, name: p.name, about: p.about, status: p.status, health: p.health, owner: name(p.owner), start: day(p.startDate), due: day(p.dueDate), openTasks: p.openTasks, doneTasks: p.doneTasks, overdueTasks: p.overdueTasks })) };
    },
  }),
  tool({
    name: 'get_project',
    description: 'One project in full: description, people with their ids, milestones, its risks that are open, and the latest updates its managers wrote. Get the project before suggesting tasks for it.',
    doing: 'Reading a project',
    input: z.object({ projectId: id }),
    run: async ({ me, from }, { projectId }) => {
      const [p, risks, updates] = await Promise.all([
        from.projects.get(me, projectId),
        from.risks.list(me, { projectId, state: 'OPEN', page: 1, pageSize: 25 }),
        from.updates.list(me, projectId, { page: 1, pageSize: 5 }),
      ]);
      return {
        id: p.id,
        key: p.key,
        name: p.name,
        description: cut(p.description, 6000),
        status: p.status,
        health: p.health,
        start: day(p.startDate),
        due: day(p.dueDate),
        openTasks: p.openTasks,
        doneTasks: p.doneTasks,
        overdueTasks: p.overdueTasks,
        people: p.members.map((m) => ({ id: m.id, name: name(m), job: m.jobTitle, role: m.role })),
        milestones: p.milestones.map((m) => ({ name: m.name, due: day(m.dueDate) })),
        risks: risks.items.map((r) => ({ title: r.title, effect: r.effect, response: r.response, level: r.level, owner: name(r.owner), review: day(r.reviewDate) })),
        updates: updates.items.map((u) => ({ by: name(u.author), on: day(u.createdAt), health: u.health, text: cut(u.body, 2000) })),
        personMayAddTasks: p.canContribute,
      };
    },
  }),
  tool({
    name: 'list_tasks',
    description: 'Lists tasks, soonest due first. Without a projectId it covers every project the person can open. "mine" keeps those assigned to the person asking.',
    doing: 'Looking at tasks',
    input: z.object({ projectId: id.optional(), mine: z.boolean().default(false), state: z.enum(TASK_STATES).optional().describe('Leave out for all'), words: z.string().max(200).optional(), page: z.number().int().min(1).max(100).default(1) }),
    run: async ({ me, from }, { projectId, mine, state, words, page }) => {
      const { items, total } = await from.tasks.list(me, { projectId, assigneeId: mine ? me.userId : undefined, state, search: words, sort: 'DUE', page, pageSize: 50 });
      return { total, page, tasks: items.map(card) };
    },
  }),
  tool({
    name: 'get_task',
    description: 'One task in full by its reference, such as EAT-4: description, checklist, subtasks, what it waits for, and comments.',
    doing: 'Reading a task',
    input: z.object({ ref: z.string().min(3).max(40) }),
    run: async ({ me, from }, { ref }) => {
      const t = await from.tasks.get(me, ref);
      return {
        ...card(t),
        projectId: t.project.id,
        type: t.type,
        description: cut(t.description, 8000),
        start: day(t.startDate),
        estimateHours: t.estimateHours,
        checklist: t.checklist.map((c) => ({ text: c.text, done: c.done })),
        subtasks: t.subtasks.map((s) => `${s.ref} ${s.title} (${s.status.name})`),
        waitsFor: t.blockedBy.map((s) => `${s.ref} ${s.title} (${s.status.name})`),
        holdsUp: t.blocking.map((s) => `${s.ref} ${s.title} (${s.status.name})`),
        comments: t.comments.slice(-40).map((c) => ({ by: name(c.author), on: day(c.createdAt), text: cut(c.body, 2000) })),
      };
    },
  }),
  tool({
    name: 'workload',
    description: 'How much open work each person has in the projects the person asking can open: open and overdue tasks, due this week, and estimated hours. It helps to share out work. It says nothing about how well anyone works.',
    doing: 'Looking at the workload',
    input: z.object({ projectId: id.optional() }),
    run: async ({ me, from }, { projectId }) => {
      const { items } = await from.updates.workload(me, { projectId });
      return items.slice(0, 100).map((w) => ({ id: w.person.id, name: name(w.person), openTasks: w.openTasks, overdue: w.overdueTasks, dueThisWeek: w.dueThisWeek, hours: w.hours, tasksWithoutEstimate: w.withoutEstimate }));
    },
  }),
  tool({
    name: 'my_calendar',
    description: 'The events and meetings on the calendar of the person asking, for up to 31 days from a date.',
    doing: 'Looking at your calendar',
    input: z.object({ from: z.iso.date().optional().describe('Today when left out'), days: z.number().int().min(1).max(31).default(7) }),
    run: async ({ me, from }, q) => {
      const start = q.from ? new Date(q.from) : today();
      const { items } = await from.events.list(me, { from: day(start)!, to: day(addDays(start, q.days - 1))! });
      return items.map((e) => ({ title: e.title, start: e.start, end: e.end, allDay: e.allDay, place: e.place, yourAnswer: e.reply, organiser: name(e.organiser) }));
    },
  }),
  tool({
    name: 'my_day',
    description: 'What SpotWork filled in for the daily report of the person asking: the tasks they finished, worked on and were held up by on a day. Use it to help them write that report.',
    doing: 'Looking at your day',
    input: z.object({ day: z.iso.date().optional().describe('Today when left out') }),
    run: async ({ me, from }, q) => {
      const d = await from.reports.draft(me, q.day ?? day(today())!);
      return { date: day(d.date), alreadySent: Boolean(d.report), tasks: d.tasks };
    },
  }),
  tool({
    name: 'read_page',
    description: 'A published knowledge base page in full.',
    doing: 'Reading a page',
    input: z.object({ pageId: id }),
    run: async ({ me, from }, { pageId }) => {
      const p = await from.knowledge.page(me, pageId, false);
      return { title: p.title, space: p.spaceName, published: day(p.publishedAt), text: cut(cleanRichText(p.content).text) };
    },
  }),
  tool({
    name: 'my_notes',
    description: 'Finds notes the person wrote, or that others shared with them, newest first. Notes of meetings are of the kind MEETING.',
    doing: 'Looking at your notes',
    input: z.object({ whose: z.enum(['mine', 'shared']).default('mine').describe('shared: notes of others that they let the person read'), words: z.string().max(200).optional(), kind: z.enum(['NOTE', 'MEETING', 'IDEA']).optional() }),
    run: async ({ me, from }, { whose, words, kind }) => {
      const { items, total } = await from.notes.list(me, { view: whose, kind, search: words, page: 1, pageSize: 25 });
      return { total, notes: items.map((n) => ({ id: n.id, title: n.title, kind: n.kind, changed: day(n.updatedAt), excerpt: n.excerpt })) };
    },
  }),
  tool({
    name: 'read_note',
    description: 'One note in full.',
    doing: 'Reading a note',
    input: z.object({ noteId: id }),
    run: async ({ me, from }, { noteId }) => {
      const n = await from.notes.get(me, noteId);
      return { title: n.title, kind: n.kind, changed: day(n.updatedAt), text: cut(cleanRichText(n.content).text) };
    },
  }),
  tool({
    name: 'list_conversations',
    description: 'The channels and conversations the person takes part in, with their ids. Use it to find the one they ask you to summarise.',
    doing: 'Looking at your conversations',
    input: z.object({}),
    run: async ({ me, from }) => {
      const { items } = await from.channels.mine(me);
      return items.slice(0, 100).map((c) => ({ id: c.id, name: c.name || c.others.map(name).join(', '), kind: c.kind, unread: c.unread, last: c.lastMessageAt }));
    },
  }),
  tool({
    name: 'read_conversation',
    description: 'The latest 100 messages of one conversation. Only when the person asks about that conversation.',
    doing: 'Reading a conversation',
    input: z.object({ conversationId: id }),
    run: async ({ me, from }, { conversationId }) => {
      const { items, more } = await from.messages.list(me, conversationId, { limit: 100 });
      return { olderLeftOut: more, messages: items.filter((m) => !m.deleted).map((m) => ({ by: name(m.author), at: m.createdAt, text: cut(m.body, 2000) })) };
    },
  }),
  tool({
    name: 'search_messages',
    description: 'Finds chat messages by words in them, in the conversations of the person asking. Only when they ask about something that was said.',
    doing: 'Searching your messages',
    input: z.object({ words: z.string().min(2).max(200) }),
    run: async ({ me, from }, { words }) => {
      const { items } = await from.messages.find(me, { search: words });
      return items.slice(0, 30).map((m) => ({ conversation: m.channelName, by: name(m.message.author), at: m.message.createdAt, text: cut(m.message.body, 1000) }));
    },
  }),
  ...proposals.map((p) =>
    tool({
      name: p.tool,
      description: p.description,
      doing: 'Writing a suggestion',
      input: p.input,
      run: async (doing, input) => {
        await p.check(doing, input);
        await doing.propose({ kind: p.kind, data: input } as Proposal);
        return 'The person now sees this suggestion with a button to accept it. Nothing has been changed yet, so do not say that it has.';
      },
    }),
  ),
];

/** What the API is told about them. The order never changes, or nothing could be reused between questions. */
export const DEFINITIONS = TOOLS.map((t) => {
  const schema = z.toJSONSchema(t.input, { io: 'input' });
  delete schema.$schema;
  return { name: t.name, description: t.description, input_schema: schema as { type: 'object' }, eager_input_streaming: true };
});

/** What came back from the model is checked before anything is done with it. */
export async function runTool(doing: Doing, called: { name: string; input: unknown }): Promise<unknown> {
  const t = TOOLS.find((x) => x.name === called.name);
  if (!t) throw badRequest('NO_SUCH_TOOL', `There is no tool called ${called.name}.`);
  const input = t.input.safeParse(called.input);
  if (!input.success) throw badRequest('INVALID_INPUT', z.prettifyError(input.error));
  return t.run(doing, input.data as never);
}
