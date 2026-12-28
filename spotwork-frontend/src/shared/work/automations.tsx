'use client';

import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowRight, Trash2 } from 'lucide-react';
import { type FormEvent, type ReactNode, useState } from 'react';
import { api, type Schemas } from '../lib/api';
import { cn } from '../lib/cn';
import { formatDateTime, fullName, label, plural } from '../lib/format';
import { useCan } from '../lib/session';
import { EmptyState, QueryView } from '../ui/data';
import { ConfirmButton, Dialog, DialogActions } from '../ui/dialog';
import { Checkbox, Field, FormError, Input, Select, Textarea } from '../ui/form';
import { Badge, Button, Notice, Panel, type Tone } from '../ui/primitives';
import { toast } from '../ui/toast';
import { type Action, ACTIONS, aboutTask, actionWords, AUDIENCES, clock, type Condition, CONDITIONS, conditionWords, NEEDS_TASK, needsTask, REPEATS, type Settings, startWith, type Template, templates, type Trigger, TRIGGERS, WEEKDAYS, whenWords } from './automation-words';
import { useProject } from './use-project';

type Automation = Schemas['AutomationDto'];
type Project = Schemas['ProjectDto'];
const STATES: Record<Schemas['AutomationState'], [string, Tone]> = { WAITING: ['Waiting', 'neutral'], DONE: ['Done', 'good'], SKIPPED: ['Not needed', 'neutral'], FAILED: ['Failed', 'bad'] };
const keysOf = <T extends object>(o: T) => Object.keys(o) as (keyof T)[];
const problem = (e: unknown) => toast(e instanceof Error ? e.message : 'That did not work.');

const useAutomations = (projectId?: string) =>
  useQuery({ queryKey: ['automations', projectId ?? 'all'], queryFn: () => api<Schemas['AutomationListDto']>('/automations', { query: { projectId } }), refetchInterval: 60_000 });

/** The automations of one project. */
export function ProjectAutomations({ project }: { project: Project }) {
  const list = useAutomations(project.id);
  const edit = project.canManage && !project.archived;
  return (
    <Panel title="Automations" actions={edit ? <NewAutomation project={project} /> : null}>
      <QueryView query={list} rows={2}>
        {({ items }) =>
          items.length ? (
            <AutomationItems items={items} />
          ) : (
            <EmptyState title="Nothing happens by itself yet.">An automation does what you would otherwise do by hand each time, such as warning people before a deadline.</EmptyState>
          )
        }
      </QueryView>
    </Panel>
  );
}

/** Those of every project the caller manages. */
export function AllAutomations() {
  const list = useAutomations();
  const [show, setShow] = useState('');
  return (
    <QueryView query={list}>
      {({ items }) => {
        const failing = items.filter((a) => a.failures > 0);
        const shown = show === 'failing' ? failing : show === 'off' ? items.filter((a) => !a.enabled) : items;
        const projects = [...new Map(shown.map((a) => [a.projectId, a.projectName]))];
        return (
          <div className="grid gap-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <p role="status" className="text-muted">
                {plural(items.length, 'automation')}, {items.filter((a) => a.enabled).length} switched on, {failing.length} failing
              </p>
              <Field label="Show">
                <Select value={show} onChange={(e) => setShow(e.target.value)}>
                  <option value="">All</option>
                  <option value="failing">Failing</option>
                  <option value="off">Switched off</option>
                </Select>
              </Field>
            </div>
            {projects.map(([id, name]) => (
              <Panel key={id} title={name}>
                <AutomationItems items={shown.filter((a) => a.projectId === id)} />
              </Panel>
            ))}
            {projects.length ? null : (
              <Panel>
                <EmptyState title={items.length ? 'None are like that.' : 'There are no automations yet.'}>{items.length ? null : 'Choose a project to add the first one to.'}</EmptyState>
              </Panel>
            )}
          </div>
        );
      }}
    </QueryView>
  );
}

function AutomationItems({ items }: { items: Automation[] }) {
  return (
    <ul className="divide-y divide-line">
      {items.map((a) => (
        <Item key={a.id} automation={a} />
      ))}
    </ul>
  );
}

function Item({ automation: a }: { automation: Automation }) {
  const queries = useQueryClient();
  const project = useProject(a.projectId).data;
  const [open, setOpen] = useState<'edit' | 'history' | null>(null);
  const [busy, setBusy] = useState(false);
  const refresh = () => queries.invalidateQueries({ queryKey: ['automations'] });
  const turn = async () => {
    setBusy(true);
    try {
      await api(`/automations/${a.id}`, { method: 'PATCH', body: { version: a.version, enabled: !a.enabled } });
      toast(a.enabled ? 'Switched off' : 'Switched on');
    } catch (e) {
      problem(e);
    }
    await refresh();
    setBusy(false);
  };
  return (
    <li aria-label={a.name} className="grid gap-3 px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex flex-wrap items-center gap-2 font-semibold break-words">
            {a.name} {a.enabled ? <Badge tone="good">On</Badge> : <Badge>Off</Badge>} {a.failures ? <Badge tone="bad">{`Failed ${plural(a.failures, 'time')} in a row`}</Badge> : null}
          </h3>
          <p className="text-sm text-muted">
            {a.owner ? `${fullName(a.owner)} answers for it. ` : ''}
            {a.lastRunAt ? `Last set off ${formatDateTime(a.lastRunAt)}: ${STATES[a.lastState ?? 'WAITING'][0].toLowerCase()}.` : 'It has not been set off yet.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" aria-label={`History of ${a.name}`} onClick={() => setOpen('history')}>
            History
          </Button>
          {a.canEdit ? (
            <>
              <Button size="sm" variant="secondary" aria-label={`Edit ${a.name}`} disabled={!project} onClick={() => setOpen('edit')}>
                Edit
              </Button>
              <Button size="sm" variant="secondary" busy={busy} aria-label={`Switch ${a.enabled ? 'off' : 'on'} ${a.name}`} onClick={() => void turn()}>
                {a.enabled ? 'Switch off' : 'Switch on'}
              </Button>
              <ConfirmButton
                variant="ghost"
                trigger="Delete"
                label={`Delete ${a.name}`}
                title={`Delete ${a.name}?`}
                description="Its history goes too. What it did in the project stays."
                confirm="Delete"
                onConfirm={async () => {
                  await api(`/automations/${a.id}`, { method: 'DELETE' });
                  await refresh();
                  toast('Automation deleted');
                }}
              />
            </>
          ) : null}
        </div>
      </div>
      <div className="flex flex-col gap-2 md:flex-row md:items-stretch">
        <Card title="When" lines={[whenWords(a.trigger, project)]} />
        <Arrow />
        {a.conditions.length ? (
          <>
            <Card title="Only if" lines={a.conditions.map((c) => conditionWords(c, project))} />
            <Arrow />
          </>
        ) : null}
        <Card title="Then" lines={a.actions.map((x) => actionWords(x, project))} />
      </div>
      {open === 'history' ? <Runs automation={a} close={() => setOpen(null)} /> : null}
      {open === 'edit' && project ? <Builder project={project} automation={a} start={{ name: a.name, trigger: a.trigger, conditions: a.conditions, actions: a.actions }} close={() => setOpen(null)} /> : null}
    </li>
  );
}

function Card({ title, lines }: { title: string; lines: string[] }) {
  return (
    <div className="min-w-0 flex-1 rounded-md border border-line bg-canvas px-3 py-2 text-sm">
      <p className="font-semibold text-muted">{title}</p>
      <ul className="grid gap-0.5">
        {lines.map((l, i) => (
          <li key={i} className="break-words">
            {l}
          </li>
        ))}
      </ul>
    </div>
  );
}
/** `down` where the parts are always beneath each other. */
function Arrow({ down }: { down?: boolean }) {
  return (
    <span aria-hidden className="self-center justify-self-center text-muted">
      {down ? null : <ArrowRight className="hidden size-4 md:block" />}
      <ArrowDown className={cn('size-4', !down && 'md:hidden')} />
    </span>
  );
}

function Runs({ automation: a, close }: { automation: Automation; close: () => void }) {
  const queries = useQueryClient();
  const [failed, setFailed] = useState<unknown>(null);
  const runs = useInfiniteQuery({
    queryKey: ['automations', 'runs', a.id],
    queryFn: ({ pageParam }) => api<Schemas['AutomationRunPageDto']>(`/automations/${a.id}/runs`, { query: { cursor: pageParam, limit: 20 } }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    refetchInterval: 10_000,
  });
  const again = async (id: string) => {
    setFailed(null);
    try {
      await api(`/automations/runs/${id}/again`, { method: 'POST' });
    } catch (e) {
      setFailed(e);
    }
    await queries.invalidateQueries({ queryKey: ['automations'] });
  };
  const items = runs.data?.pages.flatMap((p) => p.items);
  return (
    <Dialog open onOpenChange={close} title={`History of ${a.name}`} description="Kept for 90 days. A run that failed goes on where it stopped when you try it again.">
      <FormError error={failed ?? runs.error} />
      {items?.length === 0 ? <p className="text-muted">It has not been set off yet.</p> : null}
      <ul aria-label="Runs" className="divide-y divide-line">
        {items?.map((r) => (
          <li key={r.id} className="flex items-start justify-between gap-3 py-3">
            <div className="min-w-0 text-sm">
              <p className="flex flex-wrap items-center gap-2">
                <Badge tone={STATES[r.state][1]}>{STATES[r.state][0]}</Badge> {r.about ? <span className="font-medium">{r.about}</span> : null}
                <span className="text-muted">{formatDateTime(r.createdAt)}</span>
              </p>
              {r.steps.map((s, i) => (
                <p key={i} className="break-words">
                  {s}
                </p>
              ))}
              {r.error ? <p className={cn('break-words', r.state === 'FAILED' ? 'text-bad' : 'text-muted')}>{r.error}</p> : null}
            </div>
            {r.state === 'FAILED' && a.canEdit ? (
              <Button size="sm" variant="secondary" aria-label={`Try ${r.about || 'it'} again`} onClick={() => void again(r.id)}>
                Try again
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {runs.hasNextPage ? (
        <Button size="sm" variant="secondary" busy={runs.isFetchingNextPage} onClick={() => void runs.fetchNextPage()}>
          Show older runs
        </Button>
      ) : null}
    </Dialog>
  );
}

/** First what to start from, then the builder. */
export function NewAutomation({ project, size = 'sm' }: { project: Project; size?: 'sm' | 'md' }) {
  const requests = useCan()('request.manage');
  const [step, setStep] = useState<'closed' | 'choose' | Template>('closed');
  const blank: Template = { name: '', about: '', trigger: { kind: 'task.created' }, conditions: [], actions: [{ kind: 'NOTIFY', audience: 'MANAGERS', text: '' }] };
  return (
    <>
      <Button size={size} onClick={() => setStep('choose')}>
        New automation
      </Button>
      <Dialog open={step === 'choose'} onOpenChange={() => setStep('closed')} title="New automation" description="Start from one of these and change what you like, or build your own.">
        <ul aria-label="Templates" className="grid gap-2">
          {[blank, ...templates(project).filter((t) => requests || !t.requests)].map((t) => (
            <li key={t.name}>
              <button type="button" className="w-full rounded-md border border-line px-4 py-2.5 text-left hover:border-primary hover:bg-sunken" onClick={() => setStep(t)}>
                <span className="block font-medium">{t.name || 'Build your own'}</span>
                {t.about ? <span className="block text-sm text-muted">{t.about}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      </Dialog>
      {typeof step === 'object' ? <Builder project={project} start={step} close={() => setStep('closed')} /> : null}
    </>
  );
}

/** Steps carry a number of their own, so that taking one away leaves the others as they are. */
const numbered = <T,>(items: T[]) => items.map((item) => ({ id: crypto.randomUUID(), item }));

function Builder({ project, automation, start, close }: { project: Project; automation?: Automation; start: Settings & { name: string }; close: () => void }) {
  const queries = useQueryClient();
  const requests = useCan()('request.manage');
  const [name, setName] = useState(start.name);
  const [trigger, setTrigger] = useState(start.trigger);
  const [conditions, setConditions] = useState(() => numbered(start.conditions));
  const [actions, setActions] = useState(() => numbered(start.actions));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const task = aboutTask(trigger.kind);

  const begin = (t: Trigger) => {
    setTrigger(t);
    if (aboutTask(t.kind)) return;
    setConditions([]);
    setActions((all) => all.flatMap(({ id, item }) => startWith({ trigger, conditions: [], actions: [item] }, t).actions.map((x) => ({ id, item: x }))));
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const settings = { trigger, conditions: conditions.map((c) => c.item), actions: actions.map((a) => a.item) };
    try {
      if (automation) await api(`/automations/${automation.id}`, { method: 'PATCH', body: { version: automation.version, name, settings } });
      else await api('/automations', { method: 'POST', body: { projectId: project.id, name, ...settings } });
      await queries.invalidateQueries({ queryKey: ['automations'] });
      toast(automation ? 'Automation saved' : 'Automation added and switched on');
      close();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={close} title={automation ? `Edit ${automation.name}` : 'New automation'} description="It works with your rights in this project, and you answer for it.">
      <form className="grid gap-4" onSubmit={(e) => void save(e)}>
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={80} />
        </Field>
        <Step title="When">
          <TriggerFields trigger={trigger} onChange={begin} project={project} requests={requests} />
        </Step>
        {task ? (
          <>
            <Arrow down />
            <Step title="Only if" note="Leave empty for every task">
              {conditions.map(({ id, item }, i) => (
                <Part key={id} name={`condition ${i + 1}`} remove={() => setConditions(conditions.filter((c) => c.id !== id))}>
                  <ConditionFields n={i + 1} condition={item} project={project} onChange={(next) => setConditions(conditions.map((c) => (c.id === id ? { id, item: next } : c)))} />
                </Part>
              ))}
              {conditions.length < 5 ? (
                <Button size="sm" variant="secondary" className="justify-self-start" onClick={() => setConditions([...conditions, ...numbered<Condition>([{ kind: 'PRIORITY', values: ['URGENT'] }])])}>
                  Add a condition
                </Button>
              ) : null}
            </Step>
          </>
        ) : null}
        <Arrow down />
        <Step title="Then" note="In this order">
          {actions.map(({ id, item }, i) => (
            <Part key={id} name={`step ${i + 1}`} remove={actions.length > 1 ? () => setActions(actions.filter((a) => a.id !== id)) : undefined}>
              <ActionFields n={i + 1} action={item} task={task} project={project} onChange={(next) => setActions(actions.map((a) => (a.id === id ? { id, item: next } : a)))} />
            </Part>
          ))}
          {actions.length < 5 ? (
            <Button size="sm" variant="secondary" className="justify-self-start" onClick={() => setActions([...actions, ...numbered<Action>([{ kind: 'NOTIFY', audience: 'MANAGERS', text: '' }])])}>
              Add a step
            </Button>
          ) : null}
        </Step>
        {actions.length ? null : <Notice tone="warn">Add at least one step.</Notice>}
        <FormError error={error} />
        <DialogActions>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" busy={busy} disabled={!actions.length}>
            {automation ? 'Save' : 'Add and switch on'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

function Step({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <fieldset className="grid gap-3 rounded-lg border border-line bg-canvas px-4 pt-1 pb-4">
      <legend className="px-1 font-semibold">
        {title} {note ? <span className="text-sm font-normal text-muted">{note}</span> : null}
      </legend>
      {children}
    </fieldset>
  );
}
function Part({ name, remove, children }: { name: string; remove?: () => void; children: ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-md border border-line bg-surface p-3">
      <div className="grid min-w-0 flex-1 gap-3">{children}</div>
      {remove ? (
        <Button size="icon" variant="ghost" aria-label={`Remove ${name}`} onClick={remove}>
          <Trash2 />
        </Button>
      ) : null}
    </div>
  );
}

function Options({ from }: { from: Partial<Record<string, string>> }) {
  return Object.entries(from).map(([value, words]) => (
    <option key={value} value={value}>
      {words}
    </option>
  ));
}
const byId = (items: { id: string; name: string }[]) => Object.fromEntries(items.map((s) => [s.id, s.name]));
const START: Partial<Record<Trigger['kind'], Partial<Trigger>>> = { 'task.dueSoon': { days: 2 }, 'task.overdue': { days: 1 }, 'task.blocked': { days: 2 }, schedule: { repeat: 'WEEKLY', weekday: 1, hour: 8 } };

function TriggerFields({ trigger: t, onChange, project, requests }: { trigger: Trigger; onChange: (t: Trigger) => void; project: Project; requests: boolean }) {
  const types = useQuery({ queryKey: ['request-types'], queryFn: () => api<Schemas['RequestTypeListDto']>('/request-types'), enabled: requests && t.kind === 'request.approved' });
  const usable = types.data?.items.filter((x) => !x.archived && !x.confidential && x.purpose === 'GENERAL') ?? [];
  const kinds = Object.fromEntries(Object.entries(TRIGGERS).filter(([k]) => requests || k !== 'request.approved' || t.kind === k));
  return (
    <>
      <Field label="What sets it off">
        <Select value={t.kind} onChange={(e) => onChange({ kind: e.target.value as Trigger['kind'], ...START[e.target.value as Trigger['kind']] })}>
          <Options from={kinds} />
        </Select>
      </Field>
      {t.kind === 'task.status' ? (
        <Field label="Which status">
          <Select value={t.statusId ?? ''} onChange={(e) => onChange({ ...t, statusId: e.target.value || undefined })}>
            <option value="">Any</option>
            <Options from={byId(project.statuses)} />
          </Select>
        </Field>
      ) : null}
      {t.days === undefined ? null : (
        <Field label={t.kind === 'task.dueSoon' ? 'Days before' : t.kind === 'task.overdue' ? 'Days late' : 'Days without a change'}>
          <Input type="number" min={1} max={30} required value={t.days || ''} onChange={(e) => onChange({ ...t, days: Number(e.target.value) })} />
        </Field>
      )}
      {t.kind === 'request.approved' ? (
        <Field label="Which kind of request" hint="People of this project will read what is taken from the request.">
          <Select required value={t.requestTypeId ?? ''} onChange={(e) => onChange({ ...t, requestTypeId: e.target.value || undefined })}>
            <option value="">Choose</option>
            {usable.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}, {x.organisationName}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      {t.kind === 'schedule' ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="How often">
            <Select value={t.repeat} onChange={(e) => onChange({ ...t, repeat: e.target.value as Trigger['repeat'], weekday: e.target.value === 'WEEKLY' ? 1 : undefined })}>
              <Options from={REPEATS} />
            </Select>
          </Field>
          {t.repeat === 'WEEKLY' ? (
            <Field label="Day">
              <Select value={t.weekday} onChange={(e) => onChange({ ...t, weekday: Number(e.target.value) })}>
                {WEEKDAYS.map((d, i) => (
                  <option key={d} value={i + 1}>
                    {d}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field label="Time, in Lagos">
            <Select value={t.hour} onChange={(e) => onChange({ ...t, hour: Number(e.target.value) })}>
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>
                  {clock(h)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      ) : null}
    </>
  );
}

const PRIORITIES = { LOW: label('LOW'), MEDIUM: label('MEDIUM'), HIGH: label('HIGH'), URGENT: label('URGENT') };
const TYPES = { TASK: label('TASK'), STORY: label('STORY'), BUG: label('BUG') };
const FIRST: Record<Condition['kind'], string[]> = { PRIORITY: ['URGENT'], TYPE: ['BUG'], LABEL: [], ASSIGNED: ['no'] };

function ConditionFields({ n, condition: c, onChange, project }: { n: number; condition: Condition; onChange: (c: Condition) => void; project: Project }) {
  const choices: Record<string, string> = c.kind === 'PRIORITY' ? PRIORITIES : c.kind === 'TYPE' ? TYPES : byId(project.labels);
  return (
    <>
      <Field label={`Condition ${n}`}>
        <Select value={c.kind} onChange={(e) => onChange({ kind: e.target.value as Condition['kind'], values: FIRST[e.target.value as Condition['kind']] })}>
          <Options from={CONDITIONS} />
        </Select>
      </Field>
      {c.kind === 'ASSIGNED' ? (
        <Field label="Answer">
          <Select value={c.values[0]} onChange={(e) => onChange({ ...c, values: [e.target.value] })}>
            <option value="yes">Yes</option>
            <option value="no">No, nobody</option>
          </Select>
        </Field>
      ) : (
        <Ticks legend="One of these is enough" choices={choices} chosen={c.values} onChange={(values) => onChange({ ...c, values })} none="This project has no labels." />
      )}
    </>
  );
}

function Ticks({ legend, choices, chosen, onChange, none }: { legend: string; choices: Record<string, string>; chosen: string[]; onChange: (ids: string[]) => void; none: string }) {
  const ids = keysOf(choices);
  return (
    <fieldset>
      <legend className="text-sm font-medium">{legend}</legend>
      {ids.length ? (
        <div className="mt-1 grid max-h-44 grid-cols-1 gap-x-4 overflow-y-auto sm:grid-cols-2">
          {ids.map((id) => (
            // Someone who left the project is dropped here, for the server would refuse them.
            <Checkbox key={id} label={choices[id]} checked={chosen.includes(id)} onChange={(e) => onChange(ids.filter((x) => (x === id ? e.target.checked : chosen.includes(x))))} />
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted">{none}</p>
      )}
    </fieldset>
  );
}

function ActionFields({ n, action: a, task, project, onChange }: { n: number; action: Action; task: boolean; project: Project; onChange: (a: Action) => void }) {
  const kinds = Object.fromEntries(Object.entries(ACTIONS).filter(([k]) => task || !NEEDS_TASK.includes(k as Action['kind'])));
  const audiences = Object.fromEntries(Object.entries(AUDIENCES).filter(([k]) => task || !needsTask(k as Action['audience'])));
  const members = Object.fromEntries(project.members.filter((m) => a.kind === 'NOTIFY' || a.kind === 'SUMMARY' || m.role !== 'VIEWER').map((m) => [m.id, fullName(m)]));
  const tells = a.kind === 'NOTIFY' || a.kind === 'SUMMARY';
  const start = (kind: Action['kind']): Action => ({
    kind,
    ...(kind === 'STATUS' ? { statusId: project.statuses[0]?.id } : {}),
    ...(kind === 'PRIORITY' ? { priority: 'HIGH' as const } : {}),
    ...(kind === 'NOTIFY' || kind === 'SUMMARY' ? { audience: 'MANAGERS' as const } : {}),
  });
  return (
    <>
      <Field label={`Step ${n}`}>
        <Select value={a.kind} onChange={(e) => onChange(start(e.target.value as Action['kind']))}>
          <Options from={kinds} />
        </Select>
      </Field>
      {a.kind === 'STATUS' ? (
        <Field label="To" hint="Only where the workflow allows the move.">
          <Select value={a.statusId} onChange={(e) => onChange({ ...a, statusId: e.target.value })}>
            <Options from={byId(project.statuses)} />
          </Select>
        </Field>
      ) : null}
      {tells ? (
        <Field label="Who">
          <Select value={a.audience} onChange={(e) => onChange({ ...a, audience: e.target.value as Action['audience'], userIds: undefined })}>
            <Options from={audiences} />
          </Select>
        </Field>
      ) : null}
      {a.kind === 'COMMENT' || a.kind === 'NOTIFY' || a.kind === 'CREATE_TASK' ? (
        <Field label={a.kind === 'CREATE_TASK' ? 'Title' : 'Words'} hint={`Filled in for you: ${task ? '{task}, ' : ''}{project}, {milestone} and {request}, where there is one.`}>
          <Input required minLength={2} maxLength={180} value={a.text ?? ''} onChange={(e) => onChange({ ...a, text: e.target.value })} />
        </Field>
      ) : null}
      {a.kind === 'CREATE_TASK' ? (
        <Field label="Description, if any">
          <Textarea maxLength={2000} value={a.description ?? ''} onChange={(e) => onChange({ ...a, description: e.target.value || undefined })} />
        </Field>
      ) : null}
      {a.kind === 'PRIORITY' || a.kind === 'CREATE_TASK' ? (
        <Field label="Priority">
          <Select value={a.priority ?? 'MEDIUM'} onChange={(e) => onChange({ ...a, priority: e.target.value as Action['priority'] })}>
            <Options from={PRIORITIES} />
          </Select>
        </Field>
      ) : null}
      {a.kind === 'CREATE_TASK' ? (
        <Field label="Due after how many days" hint="Leave empty for no date.">
          <Input type="number" min={0} max={365} value={a.dueInDays ?? ''} onChange={(e) => onChange({ ...a, dueInDays: e.target.value === '' ? undefined : Number(e.target.value) })} />
        </Field>
      ) : null}
      {a.kind === 'ASSIGN' || a.kind === 'CREATE_TASK' || (tells && a.audience === 'PEOPLE') ? (
        <Ticks legend={tells ? 'People to tell' : 'People who get it'} choices={members} chosen={a.userIds ?? []} onChange={(userIds) => onChange({ ...a, userIds })} none="This project has no people yet." />
      ) : null}
      {a.kind === 'ASSIGN' ? <Checkbox label="Take it from whoever has it now" checked={a.replace ?? false} onChange={(e) => onChange({ ...a, replace: e.target.checked })} /> : null}
    </>
  );
}
