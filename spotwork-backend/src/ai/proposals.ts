import { z } from 'zod';
import type { AiProposalKind } from '../generated/prisma/client.js';
import { badRequest } from '../common/errors.js';
import type { Doing } from './ai-tools.js';

const id = z.string().uuid();
const text = (most: number) => z.string().trim().max(most);
const title = z.string().trim().min(2).max(200);

const tasks = z.object({
  projectId: id,
  tasks: z
    .array(
      z.object({
        title,
        description: text(10_000).default('').describe('Plain text. For a user story: who wants what and why, then the acceptance criteria.'),
        type: z.enum(['TASK', 'BUG', 'STORY']).default('TASK'),
        priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
        assigneeIds: z.array(id).max(5).default([]).describe('Only people of the project, and only when the person asking manages it and wants the work given out. Otherwise leave it empty'),
        dueDate: z.iso.date().nullable().default(null),
        estimateHours: z.number().min(0).max(999).nullable().default(null),
      }),
    )
    .min(1)
    .max(25),
});
const risk = z.object({ projectId: id, title, effect: text(2000).describe('What would happen'), response: text(2000).describe('What to do about it'), likelihood: z.enum(['LOW', 'MEDIUM', 'HIGH']), impact: z.enum(['LOW', 'MEDIUM', 'HIGH']) });
const comment = z.object({ taskRef: z.string().min(3).max(40), body: z.string().trim().min(1).max(5000) });
const note = z.object({ title, kind: z.enum(['NOTE', 'MEETING', 'IDEA']).default('NOTE'), text: z.string().trim().min(1).max(10_000) });

export type Proposal =
  | { kind: 'TASKS'; data: z.infer<typeof tasks> }
  | { kind: 'RISK'; data: z.infer<typeof risk> }
  | { kind: 'COMMENT'; data: z.infer<typeof comment> }
  | { kind: 'NOTE'; data: z.infer<typeof note> };

/** Something that was made when a person accepted a suggestion. */
export interface Made {
  label: string;
  link: string;
}

interface Kind<T extends z.ZodType> {
  kind: AiProposalKind;
  tool: string;
  description: string;
  input: T;
  /** Refuses early what could not be done anyway, so that the assistant can put it right. */
  check: (doing: Doing, data: z.infer<T>) => Promise<void>;
}
const kind = <T extends z.ZodType>(k: Kind<T>): Kind<z.ZodType> => k;

const mayChange = async ({ me, from }: Doing, projectId: string) => {
  const p = await from.projects.get(me, projectId);
  if (!p.canContribute) throw badRequest('NOT_ALLOWED', 'The person can read this project but not change it, so there is no point in suggesting it.');
  return p;
};

export const proposals = [
  kind({
    kind: 'TASKS',
    tool: 'suggest_tasks',
    description: 'Suggests new tasks, stories or bugs for one project. The person chooses which to keep and accepts them. Get the project first, for its id and people.',
    input: tasks,
    check: async (doing, data) => {
      const p = await mayChange(doing, data.projectId);
      if (!p.canManage && data.tasks.some((t) => t.assigneeIds.length)) throw badRequest('MANAGERS_ASSIGN', 'The person does not manage this project, so they cannot give out its tasks, not even to themselves. Suggest the tasks again without assigneeIds, and say that a manager chooses who does them.');
      const people = new Set(p.members.map((m) => m.id));
      if (data.tasks.some((t) => t.assigneeIds.some((a) => !people.has(a)))) throw badRequest('NOT_A_MEMBER', 'Only people of the project can be given its tasks.');
    },
  }),
  kind({ kind: 'RISK', tool: 'suggest_risk', description: 'Suggests a risk to add to a project.', input: risk, check: async (doing, data) => void (await mayChange(doing, data.projectId)) }),
  kind({
    kind: 'COMMENT',
    tool: 'suggest_comment',
    description: 'Suggests a comment on a task. It would appear under the name of the person who accepts it.',
    input: comment,
    check: async ({ me, from }, data) => void (await from.tasks.get(me, data.taskRef)),
  }),
  kind({ kind: 'NOTE', tool: 'suggest_note', description: 'Suggests a private note for the person asking, such as the summary of a meeting with its action items.', input: note, check: async () => {} }),
];

/** Done with the rights of whoever accepted it, through the same services as by hand. `done` holds what an earlier attempt already made. */
export async function carryOut({ me, from }: Omit<Doing, 'propose'>, p: Proposal, leaveOut: number[], done: Record<string, Made>, made: (key: string, m: Made) => Promise<void>): Promise<void> {
  switch (p.kind) {
    case 'TASKS':
      for (const [i, t] of p.data.tasks.entries()) {
        if (leaveOut.includes(i) || done[i]) continue;
        const { ref, title: name } = await from.tasks.create(me, p.data.projectId, t);
        await made(String(i), { label: `${ref} ${name}`, link: `/tasks/${ref}` });
      }
      return;
    case 'RISK': {
      const { projectId, ...data } = p.data;
      const r = await from.risks.create(me, projectId, data);
      return made('0', { label: r.title, link: `/projects/${projectId}?view=risks` });
    }
    case 'COMMENT': {
      const t = await from.tasks.get(me, p.data.taskRef);
      await from.tasks.addComment(me, t.id, { body: p.data.body });
      return made('0', { label: `Comment on ${t.ref}`, link: `/tasks/${t.ref}` });
    }
    case 'NOTE': {
      const n = await from.notes.create(me, p.data);
      return made('0', { label: n.title, link: `/notes/${n.id}` });
    }
  }
}
