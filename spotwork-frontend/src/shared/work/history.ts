import type { Schemas } from '../lib/api';
import { formatDate, fullName, label, plural } from '../lib/format';

type Change = Pick<Schemas['TaskActivityDto'], 'field' | 'from' | 'to'>;

const FIELDS: Record<string, string> = {
  title: 'title',
  type: 'type',
  priority: 'priority',
  startDate: 'start date',
  dueDate: 'due date',
  estimate: 'estimate',
  assignees: 'assigned people',
  status: 'status',
  milestone: 'milestone',
  labels: 'labels',
  sprint: 'sprint',
  epic: 'epic',
  release: 'release',
  points: 'points',
};

/** A change to a task in words, after the name of whoever made it. */
export function describe({ field, from, to }: Change): string {
  const word = (v: string) => (field === 'startDate' || field === 'dueDate' ? formatDate(v) : field === 'estimate' ? plural(Number(v), 'hour') : label(v));
  if (field === 'created') return 'created the task';
  if (field === 'comment') return `commented “${to}”`;
  if (field === 'recurring') return 'added this repeating task';
  if (field === 'description') return 'changed the description';
  if (field === 'commentDeleted') return 'deleted a comment';
  if (field === 'blockedBy') return to ? `made it wait for ${to}` : `stopped it waiting for ${from}`;
  if (field === 'file') return to ? `added the file ${to}` : `removed the file ${from}`;
  if (field === 'checklistDone') return `ticked off “${to}”`;
  if (field === 'checklistReopened') return `unticked “${to}”`;
  if (field === 'checklist') {
    if (from && to) return `changed “${from}” to “${to}” in the checklist`;
    return to ? `added “${to}” to the checklist` : `removed “${from}” from the checklist`;
  }
  const name = FIELDS[field] ?? field;
  if (!to) return `cleared the ${name}`;
  return from ? `changed the ${name} from ${word(from)} to ${word(to)}` : `set the ${name} to ${word(to)}`;
}

/** Repeating tasks are added by SpotWork itself. */
export const actorOf = (a: Pick<Schemas['TaskActivityDto'], 'field' | 'actor' | 'automation'>) =>
  a.automation ? `The automation ${a.automation}` : a.field === 'recurring' ? 'SpotWork' : a.actor ? fullName(a.actor) : 'A former colleague';
