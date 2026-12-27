'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, ChevronsUp, Equal, Hourglass } from 'lucide-react';
import Link from 'next/link';
import { useDeferredValue, useState } from 'react';
import { api, type Schemas } from '../lib/api';
import { cn } from '../lib/cn';
import { formatDate, fullName, label } from '../lib/format';
import { EmptyState, Pager, QueryView, Table } from '../ui/data';
import { Field, Input, Select } from '../ui/form';
import { Avatar, Badge, Panel, Spot, type Tone } from '../ui/primitives';
import type { TaskState } from './task-states';

type Card = Schemas['TaskCardDto'];

export const CATEGORY_TONE: Record<Schemas['StatusCategory'], Tone> = {
  BACKLOG: 'neutral',
  TODO: 'neutral',
  ACTIVE: 'primary',
  DONE: 'good',
  CANCELLED: 'neutral',
};
export const TaskStatus = ({ status }: { status: Schemas['TaskStatusRefDto'] }) => (
  <Badge tone={CATEGORY_TONE[status.category]}>{status.name}</Badge>
);

const PRIORITY = { LOW: ArrowDown, MEDIUM: Equal, HIGH: ArrowUp, URGENT: ChevronsUp };
const PRIORITY_TONE = { LOW: 'good', MEDIUM: 'warn', HIGH: 'bad', URGENT: 'bad' } as const;
export function Priority({ value, compact }: { value: Schemas['TaskPriority']; compact?: boolean }) {
  const Icon = PRIORITY[value];
  return (
    <Badge tone={PRIORITY_TONE[value]}>
      <Icon aria-hidden />
      {label(value)}
      {compact ? <span className="sr-only"> priority</span> : null}
    </Badge>
  );
}

export const LABEL_COLOURS: Record<Schemas['LabelColour'], string> = {
  TEAL: '#0f8a8a',
  BLUE: '#2f6db5',
  VIOLET: '#7b5cc0',
  PINK: '#c2417c',
  RED: '#c0392b',
  ORANGE: '#d9730d',
  YELLOW: '#d4a106',
  GREEN: '#3a8a48',
  GREY: '#7f9199',
};
/** The name carries the meaning; the colour only helps the eye. */
export function Labels({ labels }: { labels: Schemas['TaskLabelDto'][] }) {
  if (!labels.length) return null;
  return (
    <ul aria-label="Labels" className="flex flex-wrap gap-1.5">
      {labels.map((l) => (
        <li key={l.id} className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-line px-2 py-0.5 text-xs font-medium">
          <Spot colour={LABEL_COLOURS[l.colour]} className="size-2" />
          <span className="truncate">{l.name}</span>
        </li>
      ))}
    </ul>
  );
}

export function DueDate({ task }: { task: Pick<Card, 'dueDate' | 'overdue'> }) {
  if (!task.dueDate) return null;
  return (
    <span className={cn('whitespace-nowrap', task.overdue && 'font-semibold text-bad')}>
      {formatDate(task.dueDate)}
      {task.overdue ? ' (overdue)' : ''}
    </span>
  );
}

export function Assignees({ people }: { people: Card['assignees'] }) {
  if (!people.length) return <span className="text-muted">Nobody</span>;
  return (
    <span className="inline-flex items-center -space-x-1.5">
      {people.slice(0, 4).map((p) => (
        <span key={p.id} title={fullName(p)}>
          <Avatar person={p} tinted className="size-7 text-xs ring-2 ring-surface" />
        </span>
      ))}
      <span className="sr-only">{people.map(fullName).join(', ')}</span>
      {people.length > 4 ? <span aria-hidden className="pl-3 text-sm text-muted">+{people.length - 4}</span> : null}
    </span>
  );
}

export function TaskTable({ tasks, caption, linked, hideProject, brief }: {
  tasks: Card[];
  caption: string;
  /** Task pages exist in the workspace only. */
  linked?: boolean;
  hideProject?: boolean;
  /** Task, status and due date only, for narrow panels. */
  brief?: boolean;
}) {
  const head = ['Task', !hideProject && !brief && 'Project', 'Status', !brief && 'Priority', 'Due', !brief && 'Assigned to'];
  return (
    <Table caption={caption} head={head.filter((h) => h !== false)}>
      {tasks.map((t) => (
        <tr key={t.id}>
          <td className={brief ? 'min-w-44' : 'min-w-64'}>
            <span className="block text-sm text-muted">
              {t.ref}
              {t.parentRef ? `, part of ${t.parentRef}` : ''}
            </span>
            {linked ? (
              <Link href={`/tasks/${t.ref}`} className="font-medium hover:underline">
                {t.title}
              </Link>
            ) : (
              <span className="font-medium">{t.title}</span>
            )}
            {brief || !t.labels.length ? null : (
              <div className="mt-1.5">
                <Labels labels={t.labels} />
              </div>
            )}
            {t.waiting ? (
              <span className="mt-0.5 flex items-center gap-1.5 text-sm text-warn">
                <Hourglass aria-hidden className="size-3.5" /> Waiting for another task
              </span>
            ) : null}
          </td>
          {hideProject || brief ? null : <td className="whitespace-nowrap">{t.project.name}</td>}
          <td>
            <TaskStatus status={t.status} />
          </td>
          {brief ? null : (
            <td>
              <Priority value={t.priority} />
            </td>
          )}
          <td>
            <DueDate task={t} />
          </td>
          {brief ? null : (
            <td>
              <Assignees people={t.assignees} />
            </td>
          )}
        </tr>
      ))}
    </Table>
  );
}

const STATES: [TaskState, string][] = [
  ['OPEN', 'Open'],
  ['DUE_TODAY', 'Due today'],
  ['OVERDUE', 'Overdue'],
  ['UPCOMING', 'Due in the next week'],
  ['UNASSIGNED', 'Not assigned'],
  ['IN_PROGRESS', 'In progress'],
  ['PENDING', 'Pending'],
  ['BLOCKED', 'Blocked'],
  ['COMPLETED', 'Completed'],
  ['CLOSED', 'Finished or cancelled'],
  ['KEPT', 'All but cancelled'],
  ['', 'All'],
];

const TABS = ['KEPT', 'OPEN', 'DUE_TODAY', 'IN_PROGRESS', 'COMPLETED', 'OVERDUE', 'BLOCKED'];

export interface Plan {
  milestones: { id: string; name: string }[];
  labels: { id: string; name: string }[];
  sprints: { id: string; name: string }[];
  epics: { id: string; name: string }[];
  releases: { id: string; name: string }[];
}
export interface PlanChoice {
  milestoneId: string;
  labelId: string;
  sprintId: string;
  epicId: string;
  releaseId: string;
}
export const ANY: PlanChoice = { milestoneId: '', labelId: '', sprintId: '', epicId: '', releaseId: '' };
const FILTERS = [
  ['Sprint', 'sprints', 'sprintId'],
  ['Epic', 'epics', 'epicId'],
  ['Release', 'releases', 'releaseId'],
  ['Milestone', 'milestones', 'milestoneId'],
  ['Label', 'labels', 'labelId'],
] as const;
/** Narrows one project's tasks. Shows only the filters the project has a use for. */
export function PlanFilter({ plan, value, onChange }: { plan: Plan; value: PlanChoice; onChange: (value: PlanChoice) => void }) {
  return FILTERS.map(([name, list, field]) =>
    plan[list].length ? (
      <Field key={field} label={name}>
        <Select value={value[field]} onChange={(e) => onChange({ ...value, [field]: e.target.value })}>
          <option value="">Any</option>
          {plan[list].map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </Select>
      </Field>
    ) : null,
  );
}

/** A searchable, paged list. Remount it with a new `key` to start from a different state. */
export function TaskList({ scope, initialState = 'OPEN', caption, linked, hideProject, personal, plan, initial }: {
  scope: { projectId?: string; assigneeId?: string; creatorId?: string; organisationId?: string; watching?: boolean };
  initialState?: TaskState;
  caption: string;
  linked?: boolean;
  hideProject?: boolean;
  /** One person's tasks, which are always assigned. */
  personal?: boolean;
  /** What to filter by, for one project. */
  plan?: Plan;
  initial?: Partial<PlanChoice>;
}) {
  const [state, setState] = useState<TaskState>(initialState);
  const [search, setSearch] = useState('');
  const [choice, setChoice] = useState<PlanChoice>({ ...ANY, ...initial });
  const term = useDeferredValue(search.trim());
  const [paging, setPaging] = useState({ key: '', page: 1 });
  const key = JSON.stringify([scope, state, term, choice]);
  const page = paging.key === key ? paging.page : 1;
  const tasks = useQuery({
    queryKey: ['tasks', { ...scope, ...choice, state, term, page }],
    queryFn: () => api<Schemas['TaskPageDto']>('/tasks', { query: { ...scope, ...choice, state, search: term, page } }),
    placeholderData: keepPreviousData,
  });
  return (
    <Panel>
      <div role="group" aria-label="Tasks shown" className="flex gap-1 overflow-x-auto border-b border-line px-3">
        {STATES.filter(([value]) => TABS.includes(value)).sort((a, b) => TABS.indexOf(a[0]) - TABS.indexOf(b[0])).map(([value, text]) => (
          <button
            key={value}
            type="button"
            aria-pressed={state === value}
            onClick={() => setState(value)}
            className={cn('border-b-2 px-2.5 py-3 text-sm font-semibold whitespace-nowrap -outline-offset-2!', state === value ? 'border-primary text-primary' : 'border-transparent text-muted hover:text-ink')}
          >
            {value === 'KEPT' ? 'All' : text}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-3 border-b border-line p-4 *:min-w-32 *:flex-1 *:first:min-w-64 *:first:flex-2">
        <Field label="Find a task">
          <Input type="search" placeholder="Words or a reference, such as EAT-4" value={search} onChange={(e) => setSearch(e.target.value)} />
        </Field>
        <Field label="Show">
          <Select value={state} onChange={(e) => setState(e.target.value as TaskState)}>
            {STATES.filter(([value]) => !personal || value !== 'UNASSIGNED').map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </Select>
        </Field>
        {plan ? <PlanFilter plan={plan} value={choice} onChange={setChoice} /> : null}
      </div>
      <QueryView query={tasks} rows={6}>
        {(data) =>
          data.items.length ? (
            <>
              <TaskTable tasks={data.items} caption={caption} linked={linked} hideProject={hideProject} />
              <Pager {...data} noun={['task', 'tasks']} onPage={(n) => setPaging({ key, page: n })} />
            </>
          ) : (
            <EmptyState title="No tasks match." />
          )
        }
      </QueryView>
    </Panel>
  );
}
