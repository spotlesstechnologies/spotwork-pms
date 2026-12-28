'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { api, type Schemas } from '../lib/api';
import { cn } from '../lib/cn';
import { companyToday, formatDate, formatDay, fullName, plural, shiftDay } from '../lib/format';
import { useOrganisationFilter, useOrganisations } from '../shell/organisation';
import { EmptyState, Pager, QueryView, Table } from '../ui/data';
import { ConfirmButton } from '../ui/dialog';
import { Checkbox, Field, FormError, Input, Select, Textarea } from '../ui/form';
import { FormDialog, type FormValues } from '../ui/form-dialog';
import { Badge, Button, Notice, Panel } from '../ui/primitives';
import { toast } from '../ui/toast';
import { AskSwap, MySwaps, SHIFT_WARNINGS, SwapsToDecide, useMySwaps } from './shift-swaps';
import { formatMinutes, fromClock, shiftEnds, shiftHours, shiftStarts, weekOf } from './work-time';

type Week = Schemas['ShiftWeekDto'];
type Planned = Schemas['PlannedShiftDto'];
type Person = Schemas['PersonRefDto'];
/** What the dialog is about: a shift there is, or a new one for someone, or for nobody yet. */
type Editing = { shift: Planned } | { person: Person | null; day: string };

const clockOf = (minute: number) => `${String(Math.floor(minute / 60) % 24).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;

export function ShiftPlan({ day: first }: { day?: string }) {
  const organisationId = useOrganisationFilter();
  const queries = useQueryClient();
  const [monday, setMonday] = useState(() => weekOf(first ?? companyToday()));
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Editing | null>(null);
  const week = useQuery({
    queryKey: ['shifts', 'week', { monday, organisationId, page }],
    queryFn: () => api<Week>('/shifts/week', { query: { day: monday, organisationId, page } }),
    placeholderData: keepPreviousData,
  });
  const go = (day: string) => {
    setMonday(weekOf(day));
    setPage(1);
  };
  const send = async <T,>(path: string, body: object) => {
    const answer = await api<T>(path, { method: 'POST', body: { ...body, organisationId: organisationId || undefined } });
    await queries.invalidateQueries({ queryKey: ['shifts'] });
    return answer;
  };
  // Until the chosen week is there, the one before stays in sight. Nobody may plan in it by mistake.
  const stale = week.isPlaceholderData;
  const drafts = stale ? 0 : (week.data?.drafts ?? 0);
  return (
    <div className="grid grid-cols-1 gap-5">
      <SwapsToDecide />
      <Panel
        title="Shifts"
        note={`Week of ${formatDate(monday)}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" aria-label="Earlier week" onClick={() => go(shiftDay(monday, -7))}>
              Earlier
            </Button>
            <Input type="date" aria-label="Week with this day" className="h-8 w-40 text-sm" value={monday} onChange={(e) => (e.target.value ? go(e.target.value) : undefined)} />
            <Button size="sm" variant="secondary" aria-label="Later week" onClick={() => go(shiftDay(monday, 7))}>
              Later
            </Button>
            <ConfirmButton
              trigger="Copy last week"
              title="Copy the week before?"
              description="Its shifts are added to this week as drafts. Those of someone who is on leave, or already works then, are left out."
              confirm="Copy"
              tone="primary"
              onConfirm={async () => {
                const { made, skipped } = await send<Schemas['CopiedShiftsDto']>('/shifts/copy', { from: shiftDay(monday, -7), to: monday });
                toast(made || skipped ? `${plural(made, 'shift')} copied${skipped ? `, ${skipped} left out` : ''}` : 'There were no shifts to copy');
              }}
            />
            {drafts ? (
              <ConfirmButton
                trigger={`Publish ${plural(drafts, 'draft')}`}
                title="Publish this week?"
                description="Everyone concerned is told about their shifts. Until then only those who plan see them."
                confirm="Publish"
                tone="primary"
                onConfirm={async () => {
                  const { shifts, people } = await send<Schemas['PublishedShiftsDto']>('/shifts/publish', { day: monday });
                  toast(`${plural(shifts, 'shift')} published, ${plural(people, 'person', 'people')} told`);
                }}
              />
            ) : null}
          </div>
        }
      >
        <QueryView query={week} rows={5}>
          {(data) =>
            data.items.length ? (
              <div inert={stale} className={cn(stale && 'opacity-50')}>
                <WeekTable week={data} onEdit={setEditing} />
                <Pager {...data} noun={['person', 'people']} onPage={setPage} />
              </div>
            ) : (
              <EmptyState title="There is nobody to plan for.">People appear here once they report to you, or you look after them.</EmptyState>
            )
          }
        </QueryView>
      </Panel>
      {week.data?.canPlanOpen ? (
        <Panel
          title="Open shifts"
          note="Nobody has them yet. People who work there can say that they would."
          actions={
            <Button size="sm" variant="secondary" disabled={stale} onClick={() => setEditing({ person: null, day: monday })}>
              <Plus aria-hidden /> Add an open shift
            </Button>
          }
        >
          {week.data.open.length ? (
            <div inert={stale} className={cn(stale && 'opacity-50')}>
            <Table caption="Open shifts" head={['Day', 'Shift', 'Where', 'Would take it']}>
              {week.data.open.map((s) => (
                <tr key={s.id}>
                  <td className="whitespace-nowrap">{formatDay(s.day)}</td>
                  <td>
                    <ShiftTile shift={s} onOpen={() => setEditing({ shift: s })} />
                  </td>
                  <td>{s.department ?? s.organisation}</td>
                  <td>{s.offers.length ? s.offers.map(fullName).join(', ') : <span className="text-muted">Nobody so far</span>}</td>
                </tr>
              ))}
            </Table>
            </div>
          ) : (
            <EmptyState title="No open shifts this week." />
          )}
        </Panel>
      ) : null}
      {editing && week.data ? <ShiftForm key={'shift' in editing ? editing.shift.id : `${editing.person?.id}|${editing.day}`} editing={editing} week={week.data} onClose={() => setEditing(null)} /> : null}
    </div>
  );
}

function WeekTable({ week, onEdit }: { week: Week; onEdit: (editing: Editing) => void }) {
  const today = companyToday();
  return (
    <Table
      caption="Shifts of the week"
      head={[
        'Person',
        ...week.days.map(({ day, holiday }) => ({
          name: day,
          cell: (
            <span className={cn(day.slice(0, 10) === today && 'text-primary')}>
              {formatDay(day)}
              {holiday ? <span className="block font-normal normal-case">{holiday}</span> : null}
            </span>
          ),
        })),
      ]}
    >
      {week.items.map(({ person, shifts, leave, minutes }) => (
        <tr key={person.id}>
          <th scope="row" className="min-w-40 px-4 py-3 text-left align-top font-medium">
            {fullName(person)}
            <span className="block text-sm font-normal text-muted">{minutes ? formatMinutes(minutes) : 'No shifts'}</span>
          </th>
          {week.days.map(({ day }) => (
            <td key={day} className="min-w-36 align-top!">
              <div className="grid gap-1.5">
                {shifts.filter((s) => s.day === day).map((s) => (
                  <ShiftTile key={s.id} shift={s} onOpen={() => onEdit({ shift: s })} />
                ))}
                {leave.includes(day) ? <Badge tone="primary">On leave</Badge> : null}
                <Button size="sm" variant="ghost" className="justify-self-start text-muted" aria-label={`Add a shift for ${fullName(person)}, ${formatDay(day)}`} onClick={() => onEdit({ person, day: day.slice(0, 10) })}>
                  <Plus aria-hidden />
                </Button>
              </div>
            </td>
          ))}
        </tr>
      ))}
    </Table>
  );
}

function ShiftTile({ shift: s, onOpen }: { shift: Planned; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn('block w-full min-w-32 rounded-md border px-2.5 py-1.5 text-left text-sm hover:border-primary', s.published ? 'border-control bg-surface' : 'border-dashed border-control bg-canvas')}
    >
      <span className="block font-medium whitespace-nowrap tabular-nums">{shiftHours(s)}</span>
      <span className="block text-muted">
        {s.name}
        {s.published ? '' : ', draft'}
      </span>
      {s.warnings.map((w) => (
        <span key={w} className="mt-1 flex items-start gap-1 text-warn">
          <TriangleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" /> {SHIFT_WARNINGS[w]}
        </span>
      ))}
    </button>
  );
}

const times = (v: FormValues) => {
  const [startMinute, end] = [fromClock(v.start!), fromClock(v.end!)];
  // An end at or before the start is on the next day.
  return { startMinute, endMinute: end > startMinute ? end : end + 1440, breakMinutes: Number(v.breakMinutes), name: v.name!, note: v.note ?? '' };
};

function ShiftForm({ editing, week, onClose }: { editing: Editing; week: Week; onClose: () => void }) {
  const queries = useQueryClient();
  const shift = 'shift' in editing ? editing.shift : null;
  const person = 'shift' in editing ? editing.shift.person : editing.person;
  const finish = async (done: string) => {
    await queries.invalidateQueries({ queryKey: ['shifts'] });
    toast(done);
  };
  // Those on this page of the plan, and whoever offered.
  const people = [...new Map([...(shift?.offers ?? []), ...(person ? [person] : []), ...week.items.map((i) => i.person)].map((p) => [p.id, p])).values()];
  return (
    <FormDialog
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={shift ? `${formatDay(shift.day)}, ${shiftHours(shift)}` : person ? `Add shifts for ${fullName(person)}` : 'Add open shifts'}
      description={shift?.published ? 'It is published, so whoever it is about is told of a change at once.' : 'It stays a draft until you publish the week.'}
      submit={shift ? 'Save' : 'Add'}
      onSubmit={async (v, data) => {
        if (shift) {
          await api(`/shifts/${shift.id}`, { method: 'PATCH', body: { ...times(v), day: v.day, ...(v.userId === (person?.id ?? '') ? {} : { userId: v.userId || null }) } });
          await finish('Saved');
        } else {
          const days = data.getAll('days');
          if (!days.length) throw new Error('Choose at least one day.');
          await api('/shifts', { method: 'POST', body: { ...times(v), days, ...(person ? { userId: person.id } : { organisationId: v.organisationId, departmentId: v.departmentId || undefined }) } });
          await finish(plural(days.length, 'shift added', 'shifts added'));
        }
      }}
    >
      {shift?.offers.length ? <Notice>{shift.offers.map(fullName).join(', ')} would take this shift.</Notice> : null}
      {shift ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Who">
            <Select name="userId" defaultValue={person?.id ?? ''}>
              {!person || week.canPlanOpen ? <option value="">Nobody yet, an open shift</option> : null}
              {people.map((p) => <option key={p.id} value={p.id}>{fullName(p)}</option>)}
            </Select>
          </Field>
          <Field label="Day">
            <Input type="date" name="day" required defaultValue={shift.day.slice(0, 10)} />
          </Field>
        </div>
      ) : (
        <>
          {person ? null : <OpenPlace />}
          <fieldset>
            <legend className="mb-1 font-medium">Days</legend>
            <div className="grid sm:grid-cols-2">
              {week.days.map(({ day, holiday }) => (
                <Checkbox key={day} name="days" value={day.slice(0, 10)} defaultChecked={'day' in editing && day.slice(0, 10) === editing.day} label={formatDay(day)} hint={holiday ?? undefined} />
              ))}
            </div>
          </fieldset>
        </>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="From">
          <Input type="time" name="start" required defaultValue={clockOf(shift?.startMinute ?? 480)} />
        </Field>
        <Field label="To">
          <Input type="time" name="end" required defaultValue={clockOf(shift?.endMinute ?? 960)} />
        </Field>
        <Field label="Break, in minutes">
          <Input type="number" name="breakMinutes" required min={0} max={240} step={5} defaultValue={shift?.breakMinutes ?? 60} />
        </Field>
      </div>
      <p className="text-sm text-muted">An end before the start is on the next day.</p>
      <Field label="What for" hint="Such as Front desk, Kitchen or Night guard.">
        <Input name="name" required maxLength={60} defaultValue={shift?.name} />
      </Field>
      <Field label="Note">
        <Textarea name="note" rows={2} maxLength={300} defaultValue={shift?.note} />
      </Field>
      {shift ? (
        <div>
          <ConfirmButton
            trigger="Delete this shift"
            title="Delete this shift?"
            description={shift.published && person ? `${fullName(person)} is told that it was cancelled.` : 'It is removed from the plan.'}
            confirm="Delete"
            onConfirm={async () => {
              await api(`/shifts/${shift.id}`, { method: 'DELETE' });
              await finish('Deleted');
              onClose();
            }}
          />
        </div>
      ) : null}
    </FormDialog>
  );
}

function OpenPlace() {
  const filter = useOrganisationFilter();
  const organisations = useOrganisations().data?.filter((o) => !o.archived) ?? [];
  const [chosen, setChosen] = useState('');
  const organisationId = chosen || filter || organisations[0]?.id || '';
  const departments = useQuery({ queryKey: ['departments', { organisationId }], queryFn: () => api<Schemas['DepartmentDto'][]>('/departments', { query: { organisationId } }), enabled: organisationId !== '' });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Organisation">
        <Select name="organisationId" required value={organisationId} onChange={(e) => setChosen(e.target.value)}>
          {organisations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </Select>
      </Field>
      <Field label="Department">
        <Select name="departmentId" key={organisationId}>
          <option value="">Anyone in the organisation</option>
          {departments.data?.filter((d) => !d.archived).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </Select>
      </Field>
    </div>
  );
}

/** One's own published shifts, and open ones to offer for. With `quiet`, nothing when there are none. */
export function MyShifts({ quiet }: { quiet?: boolean }) {
  const queries = useQueryClient();
  const mine = useQuery({ queryKey: ['shifts', 'mine'], queryFn: () => api<Schemas['MyShiftsDto']>('/shifts/mine') });
  const swaps = useMySwaps();
  const asked = new Set(swaps.data?.items.filter((s) => s.state === 'ASKED' || s.state === 'ACCEPTED').map((s) => s.shift.id));
  const offer = useMutation({
    mutationFn: ({ id, offer }: { id: string; offer: boolean }) => api(`/shifts/${id}/offer`, { method: 'POST', body: { offer } }),
    onSuccess: (_, v) => toast(v.offer ? 'Offered. You are told when the shift is yours.' : 'Offer taken back'),
    onSettled: () => queries.invalidateQueries({ queryKey: ['shifts'] }),
  });
  if (quiet && !mine.data?.items.length && !mine.data?.open.length && !swaps.data?.total) return null;
  const today = companyToday();
  return (
    <div className="grid grid-cols-1 gap-5">
      {swaps.isError ? <Notice tone="bad">Swaps of shifts could not be loaded.</Notice> : null}
      <MySwaps swaps={swaps.data?.items ?? []} />
      <Panel title="My shifts" note="Since last week, and what is planned">
        <QueryView query={mine} rows={3}>
          {({ items }) =>
            items.length ? (
              <Table caption="My shifts" head={['Day', 'Hours', 'What for', 'Where', 'Note', { name: 'Swap', cell: <span className="sr-only">Swap</span> }]}>
                {items.map((s) => (
                  <tr key={s.id} className={cn(shiftEnds(s) < Date.now() && 'text-muted')}>
                    <td className="font-medium whitespace-nowrap">
                      {formatDay(s.day)}
                      {s.day.slice(0, 10) === today ? <span className="block text-sm font-normal text-primary">Today</span> : null}
                    </td>
                    <td className="whitespace-nowrap tabular-nums">
                      {shiftHours(s)}
                      {s.breakMinutes ? <span className="block text-sm text-muted">{formatMinutes(s.breakMinutes)} break</span> : null}
                    </td>
                    <td>{s.name}</td>
                    <td>{s.department ?? s.organisation}</td>
                    <td>{s.note}</td>
                    <td>{swaps.data && shiftStarts(s) > Date.now() && !asked.has(s.id) ? <AskSwap shift={s} /> : null}</td>
                  </tr>
                ))}
              </Table>
            ) : (
              <EmptyState title="No shifts are planned for you.">Not everyone works in shifts. You are told when there are new ones.</EmptyState>
            )
          }
        </QueryView>
      </Panel>
      {mine.data?.open.length ? (
        <Panel title="Open shifts" note="Say that you would take one. Whoever plans decides.">
          <FormError error={offer.error} />
          <Table caption="Open shifts you can offer for" head={['Day', 'Hours', 'What for', 'Where', { name: 'Offer', cell: <span className="sr-only">Offer</span> }]}>
            {mine.data.open.map((s) => (
              <tr key={s.id}>
                <td className="font-medium whitespace-nowrap">{formatDay(s.day)}</td>
                <td className="whitespace-nowrap tabular-nums">{shiftHours(s)}</td>
                <td>
                  {s.name}
                  {s.note ? <span className="block text-sm text-muted">{s.note}</span> : null}
                </td>
                <td>{s.department ?? s.organisation}</td>
                <td>
                  <Button
                    size="sm"
                    variant="secondary"
                    busy={offer.isPending && offer.variables.id === s.id}
                    aria-label={`${s.offered ? 'Take back my offer' : 'I would take it'}: ${s.name}, ${formatDay(s.day)}`}
                    onClick={() => offer.mutate({ id: s.id, offer: !s.offered })}
                  >
                    {s.offered ? 'Take back my offer' : 'I would take it'}
                  </Button>
                </td>
              </tr>
            ))}
          </Table>
        </Panel>
      ) : null}
    </div>
  );
}
