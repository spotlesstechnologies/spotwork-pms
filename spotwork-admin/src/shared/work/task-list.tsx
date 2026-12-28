'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, ChevronsUp, Equal, Hourglass } from 'lucide-react';
import Link from 'next/link';
import { createContext, Fragment, type ReactNode, use, useDeferredValue, useState } from 'react';
import { api, type Schemas } from '../lib/api';
import { cn } from '../lib/cn';
import { formatDate, fullName, label } from '../lib/format';
import { EmptyState, Pager, QueryView, Table } from '../ui/data';
import { Field, Input, Select } from '../ui/form';
import { Avatar, Badge, Panel, Spot, type Tone } from '../ui/primitives';
import type { TaskState } from './task-states';

type Card = Schemas['TaskCardDto'];

/** Where tasks open beside the page one is on. Without it a link to a task is an ordinary link. */
export const OpenTask = createContext<((ref: string) => void) | null>(null);

/** Opening it in a new tab, or by any other way a browser has, still works. */
export function TaskLink({ taskRef, children, className, draggable }: { taskRef: string; children: ReactNode; className?: string; draggable?: boolean }) {
  const open = use(OpenTask);
  return (
    <Link
      href={`/tasks/${taskRef}`}
      draggable={draggable}
      className={className}
      onClick={(e) => {
        if (!open || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        open(taskRef);
      }}
    >
      {children}
    </Link>
  );
}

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

type Group = NonNullable<Schemas['ViewSettingsDto']['group']>;
const HEADING: Record<Group, (t: Card) => string> = {
  PROJECT: (t) => t.project.name,
  STATUS: (t) => t.status.name,
  PRIORITY: (t) => `${label(t.priority)} priority`,
};

export function TaskTable({ tasks, caption, linked, hideProject, brief, group, chosen, onChoose }: {
  tasks: Card[];
  caption: string;
  /** Task pages exist in the workspace only. */
  linked?: boolean;
  hideProject?: boolean;
  /** Task, status and due date only, for narrow panels. */
  brief?: boolean;
  /** The tasks already come in this order. */
  group?: Group;
  /** Ids of the tasks ticked. Without it there are no boxes. */
  chosen?: Set<string>;
  onChoose?: (ids: Set<string>) => void;
}) {
  const all = Boolean(chosen && tasks.every((t) => chosen.has(t.id)));
  const box = chosen && onChoose && {
    name: 'choose',
    cell: (
      <input
        type="checkbox"
        aria-label="Choose every task shown"
        className="block size-4 accent-primary"
        checked={all}
        ref={(el) => {
          if (el) el.indeterminate = !all && tasks.some((t) => chosen.has(t.id));
        }}
        onChange={() => onChoose(all ? new Set() : new Set(tasks.map((t) => t.id)))}
      />
    ),
  };
  const toggle = (id: string) => {
    const next = new Set(chosen);
    if (!next.delete(id)) next.add(id);
    onChoose?.(next);
  };
  const head = ['Task', !hideProject && !brief && 'Project', 'Status', !brief && 'Priority', 'Due', !brief && 'Assigned to'];
  return (
    <Table caption={caption} head={[...(box ? [box] : []), ...head.filter((h) => h !== false)]}>
      {tasks.map((t, i) => (
        <Fragment key={t.id}>
        {group && (!i || HEADING[group](tasks[i - 1]!) !== HEADING[group](t)) ? (
          <tr>
            <th scope="colgroup" colSpan={7} className="bg-sunken px-4 py-2 text-sm font-semibold">
              {HEADING[group](t)}
            </th>
          </tr>
        ) : null}
        <tr className={chosen?.has(t.id) ? 'bg-primary-soft!' : undefined}>
          {box ? (
            <td className="w-10 pr-0!">
              <input type="checkbox" aria-label={`Choose ${t.ref}`} className="block size-4 accent-primary" checked={chosen.has(t.id)} onChange={() => toggle(t.id)} />
            </td>
          ) : null}
          <td className={brief ? 'min-w-44' : 'min-w-64'}>
            <span className="block text-sm text-muted">
              {t.ref}
              {t.parentRef ? `, part of ${t.parentRef}` : ''}
            </span>
            {linked ? (
              <TaskLink taskRef={t.ref} className="font-medium hover:underline">
                {t.title}
              </TaskLink>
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
        </Fragment>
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

const SORTS = [
  ['DUE', 'Due soonest'],
  ['PRIORITY', 'Priority'],
  ['NEWEST', 'Newest'],
  ['TITLE', 'Title'],
] as const;
const GROUPS = [
  ['PROJECT', 'Project'],
  ['STATUS', 'Status'],
  ['PRIORITY', 'Priority'],
] as const;

/** Everything chosen in a list, as it is saved. What was left alone is left out. */
export type ViewSettings = Schemas['ViewSettingsDto'];

export interface Plan {
  members?: { id: string; firstName: string; lastName: string }[];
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
export function TaskList({ scope, initialState = 'OPEN', caption, linked, hideProject, personal, plan, initial, views, bulk }: {
  scope: { projectId?: string; assigneeId?: string; creatorId?: string; organisationId?: string; watching?: boolean; departmentId?: string; due?: Schemas['TaskDue'] };
  initialState?: TaskState;
  caption: string;
  linked?: boolean;
  hideProject?: boolean;
  /** One person's tasks, which are always assigned. */
  personal?: boolean;
  /** What to filter by, for one project. */
  plan?: Plan;
  initial?: Partial<PlanChoice>;
  /** Shows saved choices above the list. */
  views?: (settings: ViewSettings, apply: (settings: ViewSettings) => void) => ReactNode;
  /** Lets tasks be ticked, and shows this for the ones that are. */
  bulk?: (tasks: Card[], choose: (ids: Set<string>) => void) => ReactNode;
}) {
  const [state, setState] = useState<TaskState>(initialState);
  const [search, setSearch] = useState('');
  const [choice, setChoice] = useState<PlanChoice>({ ...ANY, ...initial });
  const [more, setMore] = useState<Pick<ViewSettings, 'priority' | 'assigneeId' | 'sort' | 'group'>>({});
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const term = useDeferredValue(search.trim());
  const [paging, setPaging] = useState({ key: '', page: 1 });
  const key = JSON.stringify([scope, state, term, choice, more]);
  const page = paging.key === key ? paging.page : 1;
  const tasks = useQuery({
    queryKey: ['tasks', { ...scope, ...choice, ...more, state, term, page }],
    queryFn: () => api<Schemas['TaskPageDto']>('/tasks', { query: { ...more, ...scope, ...choice, ...(more.assigneeId ? { assigneeId: more.assigneeId } : {}), state, search: term, page } }),
    placeholderData: keepPreviousData,
  });
  const set = (change: typeof more) => setMore({ ...more, ...change });
  const settings = Object.fromEntries(Object.entries({ state, search: term, ...choice, ...more }).filter(([, v]) => v)) as ViewSettings;
  const apply = ({ state: wanted, search: words = '', priority, assigneeId, sort, group, ...saved }: ViewSettings) => {
    setState(wanted ?? '');
    setSearch(words);
    setMore({ priority, assigneeId, sort, group });
    // Something deleted since is left out, so the list is not empty for no visible reason.
    const known = { ...ANY };
    for (const [, list, field] of FILTERS) if (plan?.[list].some((x) => x.id === saved[field])) known[field] = saved[field]!;
    setChoice(known);
  };
  return (
    <Panel>
      {views?.(settings, apply)}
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
        {plan?.members?.length && !personal ? (
          <Field label="Assigned to">
            <Select value={more.assigneeId ?? ''} onChange={(e) => set({ assigneeId: e.target.value || undefined })}>
              <option value="">Anyone</option>
              {plan.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {fullName(m)}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field label="Priority">
          <Select value={more.priority ?? ''} onChange={(e) => set({ priority: (e.target.value || undefined) as ViewSettings['priority'] })}>
            <option value="">Any</option>
            {(['URGENT', 'HIGH', 'MEDIUM', 'LOW'] as const).map((v) => (
              <option key={v} value={v}>
                {label(v)}
              </option>
            ))}
          </Select>
        </Field>
        {plan ? <PlanFilter plan={plan} value={choice} onChange={setChoice} /> : null}
        <Field label="Order">
          <Select value={more.sort ?? 'DUE'} onChange={(e) => set({ sort: e.target.value === 'DUE' ? undefined : (e.target.value as ViewSettings['sort']) })}>
            {SORTS.map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Group by">
          <Select value={more.group ?? ''} onChange={(e) => set({ group: (e.target.value || undefined) as ViewSettings['group'] })}>
            <option value="">Nothing</option>
            {GROUPS.filter(([value]) => value !== 'PROJECT' || !hideProject).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <QueryView query={tasks} rows={6}>
        {(data) =>
          data.items.length ? (
            <>
              {bulk?.(data.items.filter((t) => ticked.has(t.id)), setTicked)}
              <TaskTable tasks={data.items} caption={caption} linked={linked} hideProject={hideProject} group={more.group} {...(bulk ? { chosen: ticked, onChoose: setTicked } : {})} />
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
