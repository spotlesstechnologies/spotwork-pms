import type { Schemas } from '@/shared/lib/api';

export type About = Schemas['AiAboutDto'];
const KINDS: Record<About['kind'], string> = { TASK: 'this task', PROJECT: 'this project', CHANNEL: 'this conversation', PAGE: 'this page', NOTE: 'this note' };

/** As it stands in an address: "task:EAT-4". */
export const aboutHref = ({ kind, id }: About) => `/assistant?about=${kind.toLowerCase()}:${encodeURIComponent(id)}`;

export function readAbout(value: unknown): About | undefined {
  const [, kind = '', id = ''] = typeof value === 'string' ? (/^([a-z]+):([\w-]{3,60})$/.exec(value) ?? []) : [];
  const known = kind.toUpperCase() as About['kind'];
  return known in KINDS ? { kind: known, id } : undefined;
}

export const aboutName = ({ kind, id }: About) => (kind === 'TASK' ? id : KINDS[kind]);

export const STARTERS: Record<About['kind'] | 'ANY', string[]> = {
  ANY: ['What should I work on today?', 'Which of my deadlines are at risk?', 'Help me write my daily report from what I did today', 'Turn an idea into tasks with acceptance criteria'],
  TASK: ['Summarise this task and what was said about it', 'Write acceptance criteria for this task', 'Split this task into smaller ones'],
  PROJECT: ['Summarise where this project stands', 'Which deadlines and risks need attention?', 'Suggest the next tasks for this project'],
  CHANNEL: ['Summarise the latest messages', 'List what was decided and who will do what', 'Turn the action items into tasks'],
  PAGE: ['Summarise this page', 'What does this page ask me to do?'],
  NOTE: ['Pull the action items out of this note', 'Turn this note into tasks', 'Summarise this note'],
};
