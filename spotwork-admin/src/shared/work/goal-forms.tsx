'use client';

import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useState } from 'react';
import { api, type Schemas } from '../lib/api';
import { companyToday, formatDate, shiftDay } from '../lib/format';
import { useMe } from '../lib/session';
import { Checkbox, Field, Input, Select, Textarea } from '../ui/form';
import { FormDialog } from '../ui/form-dialog';
import { PersonPicker } from '../ui/person-picker';
import { Button } from '../ui/primitives';
import { toast } from '../ui/toast';
import { AddMark, amount, OUTCOMES, useGoalPlaces, useOpenGoal, useRefreshGoals } from './goal-parts';
import { weekOf } from './work-time';

type Objective = Schemas['ObjectiveDto'];
type Kpi = Schemas['KpiDto'];

/** Which places a dialog offers: people, or companies, departments and teams. */
type Level = 'person' | 'place';
function PlaceField({ level, personId }: { level: Level; personId?: string }) {
  const places = useGoalPlaces();
  const options = (places.data?.items ?? []).flatMap((p, at) => ((p.level === 'PERSON') === (level === 'person') ? [{ ...p, at }] : []));
  if (!options.length) return places.isSuccess ? <p className="text-muted">You can set goals only for yourself, for people who report to you, and for teams or departments you lead.</p> : null;
  return (
    <Field label="For">
      <Select key={options.length} name="place" required defaultValue={options.find((p) => p.personId === personId)?.at ?? options[0]!.at}>
        {options.map((p) => (
          <option key={p.at} value={p.at}>
            {p.name}
          </option>
        ))}
      </Select>
    </Field>
  );
}
function usePlaceOf() {
  const places = useGoalPlaces().data?.items;
  return (at: string | undefined) => {
    const p = places?.[Number(at)];
    return p ? { level: p.level, organisationId: p.organisationId, departmentId: p.departmentId, teamId: p.teamId, personId: p.personId } : { level: 'PERSON' as const };
  };
}

/** Someone's own goals are always their own to answer for. */
function OwnerField({ level, value }: { level: Level; value?: Schemas['PersonRefDto'] | null }) {
  const me = useMe();
  return level === 'place' ? <PersonPicker name="ownerId" label="Who is accountable?" defaultValue={value === undefined ? me : value} required /> : null;
}
const ownerOf = (v: Record<string, string>) => (v.ownerId ? { ownerId: v.ownerId } : {});

interface Draft {
  key: number;
  id?: string;
  name: string;
  unit: string;
  start: string;
  target: string;
  projectId: string;
}
const blank = (key: number): Draft => ({ key, name: '', unit: '', start: '0', target: '', projectId: '' });

function KeyResults({ rows, onChange }: { rows: Draft[]; onChange: (rows: Draft[]) => void }) {
  const projects = useQuery({ queryKey: ['projects', 'choices'], queryFn: () => api<Schemas['ProjectPageDto']>('/projects', { query: { pageSize: 100 } }) });
  const set = (key: number, change: Partial<Draft>) => onChange(rows.map((r) => (r.key === key ? { ...r, ...change } : r)));
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-1 text-sm font-medium">Key results: how will you know that it is reached?</legend>
      {rows.map((r, i) => (
        <div key={r.key} role="group" aria-label={`Key result ${i + 1}`} className="grid gap-3 rounded-md border border-line p-3">
          <div className="flex items-end gap-2">
            <Field label="What changes?" className="flex-1">
              <Input required minLength={2} maxLength={200} placeholder="Such as: orders lost at checkout" value={r.name} onChange={(e) => set(r.key, { name: e.target.value })} />
            </Field>
            {rows.length > 1 ? (
              <Button variant="ghost" size="icon" aria-label={`Remove key result ${i + 1}`} onClick={() => onChange(rows.filter((x) => x.key !== r.key))}>
                <X />
              </Button>
            ) : null}
          </div>
          <Field label="Measured by">
            <Select value={r.projectId} onChange={(e) => set(r.key, { projectId: e.target.value })}>
              <option value="">A number that people enter</option>
              {projects.data?.items.map((p) => (
                <option key={p.id} value={p.id}>
                  Finished share of {p.name}
                </option>
              ))}
            </Select>
          </Field>
          {r.projectId ? null : (
            <div className="grid grid-cols-3 gap-3">
              <Field label="From">
                <Input type="number" step="0.01" required value={r.start} onChange={(e) => set(r.key, { start: e.target.value })} />
              </Field>
              <Field label="To">
                <Input type="number" step="0.01" required value={r.target} onChange={(e) => set(r.key, { target: e.target.value })} />
              </Field>
              <Field label="Unit">
                <Input maxLength={20} placeholder="%" value={r.unit} onChange={(e) => set(r.key, { unit: e.target.value })} />
              </Field>
            </div>
          )}
        </div>
      ))}
      {rows.length < 8 ? (
        <Button size="sm" variant="secondary" className="justify-self-start" onClick={() => onChange([...rows, blank(Math.max(...rows.map((r) => r.key)) + 1)])}>
          Add a key result
        </Button>
      ) : null}
    </fieldset>
  );
}
const toInputs = (rows: Draft[]) => rows.map((r) => ({ id: r.id, name: r.name, unit: r.unit, start: Number(r.start), target: r.projectId ? 100 : Number(r.target), projectId: r.projectId || null }));

function Parent({ level, exclude, value }: { level: Level; exclude?: string; value?: string }) {
  const goals = useQuery({ queryKey: ['objectives', 'list', { view: 'COMPANY', choices: true }], queryFn: () => api<Schemas['ObjectivePageDto']>('/objectives', { query: { view: 'COMPANY', pageSize: 100 } }) });
  const options = goals.data?.items.filter((g) => g.id !== exclude) ?? [];
  if (!options.length) return null;
  return (
    <Field label="Contributes to" hint={level === 'person' ? 'A goal of your team, department or company.' : undefined}>
      <Select key={options.length} name="parentId" defaultValue={value ?? ''}>
        <option value="">No other goal</option>
        {options.map((g) => (
          <option key={g.id} value={g.id}>
            {g.title} ({g.placeName})
          </option>
        ))}
      </Select>
    </Field>
  );
}

export function NewObjective({ level, personId, name = 'New goal' }: { level: Level; personId?: string; name?: string }) {
  const places = useGoalPlaces();
  const placeOf = usePlaceOf();
  const open = useOpenGoal();
  const [rows, setRows] = useState<Draft[]>([blank(0)]);
  const today = companyToday();
  // Nothing to offer to someone who leads nothing.
  if (level === 'place' && !places.data?.items.some((p) => p.level !== 'PERSON')) return null;
  return (
    <FormDialog
      trigger={<AddMark>{name}</AddMark>}
      variant="primary"
      title={name}
      submit="Create goal"
      onSubmit={async (v) => {
        const goal = await api<Objective>('/objectives', { method: 'POST', body: { ...placeOf(v.place), ...ownerOf(v), title: v.title, why: v.why, startDate: v.startDate, endDate: v.endDate, parentId: v.parentId || null, keyResults: toInputs(rows) } });
        setRows([blank(0)]);
        await open(goal.id);
      }}
    >
      <PlaceField level={level} personId={personId} />
      <OwnerField level={level} />
      <Field label="What do you want to reach?">
        <Input name="title" required minLength={3} maxLength={200} />
      </Field>
      <Field label="Why does it matter?">
        <Textarea name="why" rows={2} maxLength={2000} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="From">
          <Input name="startDate" type="date" required defaultValue={today} />
        </Field>
        <Field label="Until">
          <Input name="endDate" type="date" required defaultValue={shiftDay(today, 90)} />
        </Field>
      </div>
      <KeyResults rows={rows} onChange={setRows} />
      <Parent level={level} />
    </FormDialog>
  );
}

export function EditObjective({ goal: g }: { goal: Objective }) {
  const refresh = useRefreshGoals();
  const from = () => g.keyResults.map((k, key): Draft => ({ key, id: k.id, name: k.name, unit: k.unit, start: String(k.start), target: String(k.target), projectId: k.automatic ? (k.projectId ?? 'hidden') : '' }));
  const [rows, setRows] = useState(from);
  // Someone else's project cannot be chosen again, so its key result is left alone.
  const fixed = rows.some((r) => r.projectId === 'hidden');
  return (
    <FormDialog
      trigger="Edit"
      title="Edit this goal"
      submit="Save changes"
      onSubmit={async (v) => {
        await api(`/objectives/${g.id}`, { method: 'PATCH', body: { ...ownerOf(v), title: v.title, why: v.why, startDate: v.startDate, endDate: v.endDate, parentId: v.parentId || null, ...(fixed ? {} : { keyResults: toInputs(rows) }) } });
        await refresh();
        toast('Goal saved');
      }}
    >
      <Field label="What do you want to reach?">
        <Input name="title" required minLength={3} maxLength={200} defaultValue={g.title} />
      </Field>
      <Field label="Why does it matter?">
        <Textarea name="why" rows={2} maxLength={2000} defaultValue={g.why} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="From">
          <Input name="startDate" type="date" required defaultValue={g.startDate.slice(0, 10)} />
        </Field>
        <Field label="Until">
          <Input name="endDate" type="date" required defaultValue={g.endDate.slice(0, 10)} />
        </Field>
      </div>
      <OwnerField level={g.level === 'PERSON' ? 'person' : 'place'} value={g.owner} />
      {fixed ? <p className="text-sm text-muted">Its key results follow a project that you cannot open, so they stay as they are.</p> : <KeyResults rows={rows} onChange={setRows} />}
      <Parent level={g.level === 'PERSON' ? 'person' : 'place'} exclude={g.id} value={g.parent?.id} />
    </FormDialog>
  );
}

export function CheckIn({ goal: g, name = 'Update progress', quiet }: { goal: Schemas['ObjectiveSummaryDto']; name?: string; /** One of many on a page. */ quiet?: boolean }) {
  const refresh = useRefreshGoals();
  const byHand = g.keyResults.filter((k) => !k.automatic);
  const [id, setId] = useState(byHand[0]?.id ?? '');
  const k = byHand.find((x) => x.id === id) ?? byHand[0];
  if (!k) return null;
  return (
    <FormDialog
      trigger={name}
      label={quiet ? `${name}: ${g.title}` : undefined}
      variant={quiet ? 'secondary' : 'primary'}
      title="How far has it come?"
      description={quiet ? g.title : undefined}
      submit="Save update"
      onSubmit={async (v) => {
        await api(`/objectives/${g.id}/check-ins`, { method: 'POST', body: { keyResultId: k.id, value: Number(v.value), note: v.note } });
        await refresh();
        toast('Progress saved');
      }}
    >
      <Field label="Key result">
        <Select value={k.id} onChange={(e) => setId(e.target.value)}>
          {byHand.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={`Now${k.unit ? `, in ${k.unit}` : ''}`} hint={`From ${amount(k.start, k.unit)} to ${amount(k.target, k.unit)}. It was ${amount(k.current, k.unit)}.`}>
        <Input key={`${k.id} ${k.current}`} name="value" type="number" step="0.01" required defaultValue={k.current} />
      </Field>
      <Field label="What happened?">
        <Textarea name="note" rows={3} maxLength={1000} />
      </Field>
    </FormDialog>
  );
}

export function CloseObjective({ goal: g }: { goal: Objective }) {
  const refresh = useRefreshGoals();
  return (
    <FormDialog
      trigger="Close"
      title="Close this goal"
      description="It stays readable, with everything written along the way."
      submit="Close goal"
      onSubmit={async (v) => {
        await api(`/objectives/${g.id}/close`, { method: 'POST', body: { outcome: v.outcome, note: v.note } });
        await refresh();
        toast('Goal closed');
      }}
    >
      <Field label="How did it end?">
        {/* What is proposed follows the progress, also when newer figures arrive while this is open. */}
        <Select key={g.progress} name="outcome" defaultValue={g.progress >= 100 ? 'MET' : g.progress >= 50 ? 'PARTLY' : 'MISSED'}>
          {Object.entries(OUTCOMES).map(([value, [name]]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="What did you learn?">
        <Textarea name="note" rows={3} maxLength={2000} />
      </Field>
    </FormDialog>
  );
}

const SOURCES: Record<Schemas['KpiMetric'], { name: string; unit: string; lower?: true }> = {
  TASKS_FINISHED: { name: 'Tasks finished', unit: 'tasks' },
  ON_TIME_RATE: { name: 'Finished on time', unit: '%' },
  DAYS_TO_FINISH: { name: 'Days to finish a task', unit: 'days', lower: true },
  REPORT_RATE: { name: 'Expected daily reports sent', unit: '%' },
};

export function NewKpi({ level, personId }: { level: Level; personId?: string }) {
  const places = useGoalPlaces();
  const placeOf = usePlaceOf();
  const refresh = useRefreshGoals();
  const [metric, setMetric] = useState<Schemas['KpiMetric'] | ''>('');
  const source = metric ? SOURCES[metric] : null;
  if (level === 'place' && !places.data?.items.some((p) => p.level !== 'PERSON')) return null;
  return (
    <FormDialog
      trigger={<AddMark>New KPI</AddMark>}
      title="New KPI"
      description="A figure to keep at its target, week after week or month after month."
      submit="Create KPI"
      onSubmit={async (v, data) => {
        await api('/kpis', {
          method: 'POST',
          body: { ...placeOf(v.place), ...ownerOf(v), name: v.name, about: v.about, unit: source?.unit ?? v.unit ?? '', cadence: v.cadence, target: Number(v.target), lowerIsBetter: source ? Boolean(source.lower) : data.has('lower'), metric: metric || null },
        });
        await refresh();
        toast('KPI created');
      }}
    >
      <PlaceField level={level} personId={personId} />
      <OwnerField level={level} />
      <Field label="Where does the figure come from?">
        <Select value={metric} onChange={(e) => setMetric(e.target.value as typeof metric)}>
          <option value="">People enter it</option>
          {Object.entries(SOURCES).map(([key, s]) => (
            <option key={key} value={key}>
              SpotWork: {s.name.toLowerCase()}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Name">
        <Input key={metric} name="name" required minLength={2} maxLength={120} defaultValue={source?.name} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Target">
          <Input name="target" type="number" step="0.01" required />
        </Field>
        <Field label="Unit">
          <Input key={metric} name="unit" maxLength={20} disabled={Boolean(source)} defaultValue={source?.unit} />
        </Field>
        <Field label="Each">
          <Select name="cadence">
            <option value="WEEKLY">Week</option>
            <option value="MONTHLY">Month</option>
          </Select>
        </Field>
      </div>
      {source ? null : <Checkbox name="lower" label="Less is better" hint="Such as errors or complaints." />}
      <Field label="How is it measured?">
        <Textarea name="about" rows={2} maxLength={500} />
      </Field>
    </FormDialog>
  );
}

export function EditKpi({ kpi: k }: { kpi: Kpi }) {
  const refresh = useRefreshGoals();
  return (
    <FormDialog
      trigger="Edit"
      label={`Edit ${k.name}`}
      variant="ghost"
      title="Edit this KPI"
      submit="Save changes"
      onSubmit={async (v) => {
        await api(`/kpis/${k.id}`, { method: 'PATCH', body: { name: v.name, about: v.about, target: Number(v.target) } });
        await refresh();
        toast('KPI saved');
      }}
    >
      <Field label="Name">
        <Input name="name" required minLength={2} maxLength={120} defaultValue={k.name} />
      </Field>
      <Field label={`Target${k.unit ? `, in ${k.unit}` : ''}`}>
        <Input name="target" type="number" step="0.01" required defaultValue={k.target} />
      </Field>
      <Field label="How is it measured?">
        <Textarea name="about" rows={2} maxLength={500} defaultValue={k.about} />
      </Field>
    </FormDialog>
  );
}

export function EnterKpi({ kpi: k }: { kpi: Kpi }) {
  const refresh = useRefreshGoals();
  const weekly = k.cadence === 'WEEKLY';
  const today = companyToday();
  // Usually for the period that has just ended.
  const usual = weekly ? shiftDay(weekOf(today), -7) : shiftDay(`${today.slice(0, 7)}-01`, -1);
  return (
    <FormDialog
      trigger="Enter a figure"
      label={`Enter a figure for ${k.name}`}
      title={k.name}
      submit="Save figure"
      onSubmit={async (v) => {
        await api(`/kpis/${k.id}/values`, { method: 'POST', body: { day: v.day, value: Number(v.value), note: v.note } });
        await refresh();
        toast('Figure saved');
      }}
    >
      <Field label={weekly ? 'Any day of the week it is for' : 'Any day of the month it is for'} hint={`From ${formatDate(k.values[0]!.start)}. A second figure for the same ${weekly ? 'week' : 'month'} replaces the first.`}>
        <Input name="day" type="date" required min={k.values[0]!.start.slice(0, 10)} max={today} defaultValue={usual} />
      </Field>
      <Field label={`Figure${k.unit ? `, in ${k.unit}` : ''}`}>
        <Input name="value" type="number" step="0.01" required />
      </Field>
      <Field label="Note">
        <Input name="note" maxLength={300} />
      </Field>
    </FormDialog>
  );
}
