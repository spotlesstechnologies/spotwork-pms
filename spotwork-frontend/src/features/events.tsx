'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Video } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { companyToday, formatDay, fullName, plural, shiftDay } from '@/shared/lib/format';
import { useCan } from '@/shared/lib/session';
import { EmptyState, QueryView } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Checkbox, Field, FormError, Input, Select, Textarea } from '@/shared/ui/form';
import { FormDialog, type FormValues } from '@/shared/ui/form-dialog';
import { Badge, Button, buttonStyles, Facts, Notice, PageHeader, Panel, type Tone } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { PeopleChoice, usePlaces } from './chat/start';
import { clockThere, dayThere, elsewhere, fromThere, whenOf } from './event-time';
import { useNewNote } from './notes';
import { describeRepeat } from './repeat';

type Event = Schemas['EventDetailDto'];
type Person = Pick<Schemas['PersonRefDto'], 'id' | 'firstName' | 'lastName' | 'jobTitle'>;

const REPLIES: Record<Schemas['EventReply'], [name: string, tone: Tone]> = {
  WAITING: ['No answer yet', 'neutral'],
  YES: ['Coming', 'good'],
  MAYBE: ['Maybe', 'warn'],
  NO: ['Not coming', 'bad'],
};
const REMIND: [minutes: number, name: string][] = [
  [0, 'When it starts'],
  [5, '5 minutes before'],
  [10, '10 minutes before'],
  [15, '15 minutes before'],
  [30, '30 minutes before'],
  [60, 'An hour before'],
  [1440, 'A day before'],
];

const isLink = (place: string) => /^https:\/\/\S+$/.test(place);

export const eventsBetween = (from: string, to: string) => ({
  queryKey: ['events', { from, to }],
  queryFn: () => api<Schemas['EventListDto']>('/events', { query: { from, to } }),
  // News of events arrives at once with its notification. This is for whoever turned those off.
  refetchInterval: 60_000,
});
const useRefreshEvents = () => {
  const queries = useQueryClient();
  return () => queries.invalidateQueries({ queryKey: ['events'] });
};

function bodyOf(v: FormValues, data: FormData) {
  const allDay = data.has('allDay');
  return {
    title: v.title,
    description: v.description,
    place: v.place,
    allDay,
    start: fromThere(v.startDay!, allDay ? '00:00' : v.startTime!),
    end: fromThere(allDay ? shiftDay(v.endDay!, 1) : v.endDay!, allDay ? '00:00' : v.endTime!),
    frequency: v.frequency || null,
    every: Number(v.every || 1),
    until: (v.frequency && v.until) || null,
    remindMinutes: v.remind ? Number(v.remind) : null,
    inviteIds: data.getAll('inviteIds'),
  };
}

export function NewEvent({ trigger = 'New event', ...opened }: { trigger?: string; open?: boolean; onOpenChange?: (open: boolean) => void }) {
  const refresh = useRefreshEvents();
  const router = useRouter();
  const keeps = useCan()('channel.manage');
  const places = usePlaces();
  return (
    <FormDialog
      {...opened}
      trigger={trigger}
      variant="primary"
      title="New event"
      description="Only you and the people you invite can see it, unless you put it on a company calendar."
      submit="Create event"
      onSubmit={async (values, data) => {
        const [organisationId, departmentId] = (values.calendar ?? '').split('|');
        const event = await api<Event>('/events', { method: 'POST', body: { ...bodyOf(values, data), organisationId: organisationId || null, departmentId: departmentId || null } });
        await refresh();
        toast('Event created');
        router.push(`/calendar/${event.id}`);
      }}
    >
      <EventFields />
      {keeps ? (
        <Field label="Calendar" hint="On a company calendar, everyone who works there sees it, also in the companies beneath.">
          <Select name="calendar" defaultValue="">
            <option value="">Private</option>
            {places.map((p) => (
              <option key={p.value} value={p.value}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
    </FormDialog>
  );
}

/** The next half hour, so that a new event does not start in the past. */
function soon() {
  const at = new Date(Math.ceil(Date.now() / 1_800_000) * 1_800_000);
  return { start: at.toISOString(), end: new Date(at.getTime() + 1_800_000).toISOString() };
}

function EventFields({ event: e }: { event?: Event }) {
  const directory = useCan()('employee.read');
  const [initial] = useState(() => (e ? { start: e.start, end: e.end } : soon()));
  const [allDay, setAllDay] = useState(e?.allDay ?? false);
  const [startDay, setStartDay] = useState(dayThere(initial.start));
  const [endDay, setEndDay] = useState(dayThere(new Date(Date.parse(initial.end) - (allDay ? 1 : 0))));
  const [startTime, setStartTime] = useState(allDay ? '09:00' : clockThere(initial.start));
  const [endTime, setEndTime] = useState(allDay ? '10:00' : clockThere(initial.end));
  const [frequency, setFrequency] = useState<string>(e?.frequency ?? '');
  const [people, setPeople] = useState<Person[]>(e?.invited.map((i) => i.person) ?? []);
  return (
    <>
      <Field label="Title">
        <Input name="title" required minLength={2} maxLength={200} defaultValue={e?.title} />
      </Field>
      <Checkbox name="allDay" label="All day" checked={allDay} onChange={(x) => setAllDay(x.target.checked)} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Starts on">
          <Input
            type="date"
            name="startDay"
            required
            value={startDay}
            onChange={(x) => {
              setStartDay(x.target.value);
              // An event of one day stays one day long.
              if (endDay === startDay || endDay < x.target.value) setEndDay(x.target.value);
            }}
          />
        </Field>
        {allDay ? null : (
          <Field label="At">
            <Input type="time" name="startTime" required value={startTime} onChange={(x) => setStartTime(x.target.value)} />
          </Field>
        )}
        <Field label="Ends on">
          <Input type="date" name="endDay" required min={startDay} value={endDay} onChange={(x) => setEndDay(x.target.value)} />
        </Field>
        {allDay ? null : (
          <Field label="Until">
            <Input type="time" name="endTime" required value={endTime} onChange={(x) => setEndTime(x.target.value)} />
          </Field>
        )}
      </div>
      {elsewhere() ? <p className="text-sm text-muted">These are Lagos times. Your computer is set to another time zone.</p> : null}
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Repeats">
          <Select name="frequency" value={frequency} onChange={(x) => setFrequency(x.target.value)}>
            <option value="">Does not repeat</option>
            <option value="DAILY">Daily</option>
            <option value="WEEKDAYS">Every weekday</option>
            <option value="WEEKLY">Weekly</option>
            <option value="MONTHLY">Monthly</option>
          </Select>
        </Field>
        {frequency && frequency !== 'WEEKDAYS' ? (
          <Field label={`How many ${{ DAILY: 'days', WEEKLY: 'weeks', MONTHLY: 'months' }[frequency]} apart?`}>
            <Input type="number" name="every" min={1} max={12} required defaultValue={e?.every ?? 1} />
          </Field>
        ) : null}
        {frequency ? (
          <Field label="Last day" hint="Optional">
            <Input type="date" name="until" min={startDay} defaultValue={e?.until?.slice(0, 10)} />
          </Field>
        ) : null}
      </div>
      <Field label="Where" hint="A room, an address or a link to a call. Optional.">
        <Input name="place" maxLength={300} defaultValue={e?.place} />
      </Field>
      <Field label="What is it about?" hint="Optional.">
        <Textarea name="description" maxLength={5000} defaultValue={e?.description} />
      </Field>
      <Field label="Remind people">
        <Select name="remind" defaultValue={e ? (e.remindMinutes ?? '') : 10}>
          <option value="">No reminder</option>
          {REMIND.map(([minutes, name]) => (
            <option key={minutes} value={minutes}>
              {name}
            </option>
          ))}
        </Select>
      </Field>
      {directory ? (
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-sm font-medium">Who should come?</legend>
          <PeopleChoice chosen={people} onChange={setPeople} />
          {people.length && !allDay && startDay && endDay && startTime && endTime ? (
            <Free people={people} start={fromThere(startDay, startTime)} end={fromThere(endDay, endTime)} besides={e} />
          ) : null}
        </fieldset>
      ) : null}
      {people.map((p) => (
        <input key={p.id} type="hidden" name="inviteIds" value={p.id} />
      ))}
    </>
  );
}

/** Whether the people chosen are free then. Says when they are busy, and never with what. */
function Free({ people, start, end, besides }: { people: Person[]; start: string; end: string; besides?: Event }) {
  const ids = people.map((p) => p.id);
  const known = useQuery({
    queryKey: ['events', 'availability', ids, start, end],
    queryFn: () => api<Schemas['AvailabilityDto']>('/events/availability', { method: 'POST', body: { userIds: ids, start, end } }),
    enabled: end > start,
    placeholderData: (old) => old,
    retry: false,
  });
  if (!known.data || end <= start) return null;
  // The event being changed is not in its own way.
  const itself = (b: Schemas['BusyDto']) => b.start === besides?.start && b.end === besides.end;
  const busy = known.data.items.flatMap(({ userId, busy: all }) => {
    const [first] = all.filter((b) => !itself(b));
    const person = people.find((p) => p.id === userId);
    return first && person ? [{ person, first }] : [];
  });
  return (
    <div role="status" className="text-sm">
      {busy.length ? (
        <ul className="grid gap-1 text-warn">
          {busy.map(({ person, first }) => (
            <li key={person.id}>
              {fullName(person)} is busy from {clockThere(first.start)} to {clockThere(first.end)}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted">{people.length === 1 ? 'They are free then.' : 'Everyone is free then.'}</p>
      )}
    </div>
  );
}

export function EventPage({ id }: { id: string }) {
  const event = useQuery({ queryKey: ['events', 'one', id], queryFn: () => api<Event>(`/events/${id}`) });
  return <QueryView query={event}>{(e) => <EventView event={e} />}</QueryView>;
}

/** The caller's own notes of this event. */
function EventNotes({ event: e }: { event: Event }) {
  const newNote = useNewNote();
  const start = useMutation({ mutationFn: () => newNote({ kind: 'MEETING', eventId: e.id, title: `${e.title}, ${formatDay(companyToday())}`.slice(0, 200), text: 'Decided:\n\nTo do:' }) });
  const notes = useQuery({ queryKey: ['notes', 'list', { eventId: e.id }], queryFn: () => api<Schemas['NotePageDto']>('/notes', { query: { eventId: e.id, pageSize: 20 } }) });
  return (
    <Panel title="My notes" actions={<Button size="sm" variant="secondary" busy={start.isPending} onClick={() => start.mutate()}>Write notes</Button>}>
      <FormError error={start.error} />
      {notes.data?.items.length ? (
        <ul className="divide-y divide-line">
          {notes.data.items.map((n) => (
            <li key={n.id}>
              <Link href={`/notes/${n.id}`} className="block px-5 py-3 font-medium break-words hover:bg-sunken">
                {n.title || 'Without a title'}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No notes yet.">Only you see them, until you share them.</EmptyState>
      )}
    </Panel>
  );
}

function EventView({ event: e }: { event: Event }) {
  const refresh = useRefreshEvents();
  const change = async (path: string, method: 'POST' | 'PATCH', body: object, done: string) => {
    await api(`/events/${e.id}${path}`, { method, body });
    await refresh();
    toast(done);
  };
  const reply = useMutation({ mutationFn: (to: 'YES' | 'NO' | 'MAYBE') => change('/reply', 'POST', { reply: to }, 'Your answer was sent') });
  const link = isLink(e.place);
  return (
    <>
      <p className="mb-4 text-sm">
        <Link href="/calendar" className="font-medium text-primary underline">
          Calendar
        </Link>
      </p>
      <PageHeader
        title={e.title}
        description={whenOf(e)}
        actions={
          e.canEdit ? (
            <>
              <FormDialog
                trigger="Edit"
                title="Edit event"
                description={e.repeats ? 'This changes every day of it, also those that have passed.' : undefined}
                submit="Save changes"
                onSubmit={(values, data) => change('', 'PATCH', bodyOf(values, data), 'Event saved')}
              >
                <EventFields event={e} />
              </FormDialog>
              <ConfirmButton trigger="Cancel event" title={`Cancel ${e.title}?`} description={`${e.repeats ? 'Every day of it is cancelled. ' : ''}Everyone invited is told.`} confirm="Cancel event" onConfirm={() => change('/cancel', 'POST', {}, 'Event cancelled')} />
            </>
          ) : null
        }
      />
      {e.cancelled ? (
        <div className="mb-6">
          <Notice tone="bad">This event was cancelled.</Notice>
        </div>
      ) : null}
      <div className="grid items-start gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="grid min-w-0 gap-6">
          {e.reply && !e.cancelled ? (
            <Panel title="Will you be there?">
              <div className="grid gap-3 p-5">
                <FormError error={reply.error} />
                <div role="group" aria-label="Your answer" className="flex flex-wrap gap-2">
                  {(['YES', 'MAYBE', 'NO'] as const).map((r) => (
                    <Button key={r} variant={e.reply === r ? 'primary' : 'secondary'} aria-pressed={e.reply === r} disabled={reply.isPending} onClick={() => reply.mutate(r)}>
                      {{ YES: 'Yes', MAYBE: 'Maybe', NO: 'No' }[r]}
                    </Button>
                  ))}
                </div>
              </div>
            </Panel>
          ) : null}
          <Panel title="About">
            {e.description ? <p className="p-5 break-words whitespace-pre-wrap">{e.description}</p> : <EmptyState title="No description." />}
          </Panel>
          {e.repeats && e.next.length ? (
            <Panel title="Next">
              <ul className="divide-y divide-line">
                {e.next.map((n) => (
                  <li key={n.day} className="flex min-h-14 flex-wrap items-center justify-between gap-3 px-5 py-2.5">
                    {whenOf({ ...n, allDay: e.allDay })}
                    {e.canEdit ? (
                      <ConfirmButton
                        trigger="Cancel this day"
                        label={`Cancel ${formatDay(n.day)}`}
                        variant="ghost"
                        title={`Cancel ${formatDay(n.day)}?`}
                        description="The other days stay as they are. Everyone invited is told."
                        confirm="Cancel this day"
                        onConfirm={() => change('/cancel', 'POST', { day: n.day.slice(0, 10) }, 'That day was cancelled')}
                      />
                    ) : null}
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>
        <div className="grid min-w-0 gap-6">
          <EventNotes event={e} />
          <Panel title="Details">
            <div className="lg:[&_dl]:grid-cols-1">
              <Facts
                items={[
                  [
                    'Where',
                    link ? (
                      <a key="a" href={e.place} target="_blank" rel="noopener noreferrer" className="text-primary underline">
                        {e.place}
                      </a>
                    ) : (
                      e.place || null
                    ),
                  ],
                  ['Organised by', e.organiser ? fullName(e.organiser) : 'A former colleague'],
                  ['Repeats', e.frequency ? describeRepeat({ frequency: e.frequency, every: e.every, startDate: e.day }) + (e.until ? `, until ${formatDay(e.until)}` : '') : 'No'],
                  ['Reminder', REMIND.find(([m]) => m === e.remindMinutes)?.[1] ?? 'None'],
                  ['Calendar', e.calendarName ?? 'Private'],
                ]}
              />
            </div>
          </Panel>
          {e.invited.length ? (
            <Panel title={`Invited, ${e.invited.length}`}>
              <ul aria-label="Invited" className="divide-y divide-line">
                {e.invited.map(({ person, reply: r }) => (
                  <li key={person.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                    <span>
                      <span className="font-medium">{fullName(person)}</span>
                      <span className="block text-sm text-muted">{person.jobTitle}</span>
                    </span>
                    <Badge tone={REPLIES[r][1]}>{REPLIES[r][0]}</Badge>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>
      </div>
    </>
  );
}

/** At a time, and not over. One that repeats is shown once, at its next time, so that it cannot crowd out the rest. */
const meetingsIn = (items: Schemas['EventDto'][]) =>
  items.filter((e) => !e.allDay && Date.parse(e.end) > Date.now()).filter((e, i, all) => all.findIndex((x) => x.id === e.id) === i);

/** "Join" is a link its organiser gave, to whatever service they use. Without one there is nothing to press. */
function MeetingRow({ event: e }: { event: Schemas['EventDto'] }) {
  return (
    <li className="flex items-center gap-2.5 px-4 py-2.5">
      <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary dark:text-ink">
        <Video className="size-4.5" />
      </span>
      <div className="min-w-0 flex-1">
        <Link href={`/calendar/${e.id}`} className="block text-sm font-semibold break-words hover:underline">
          {e.title}
        </Link>
        <p className="text-xs break-words text-muted">
          {whenOf(e)}
          {e.place && !isLink(e.place) ? `. ${e.place}` : ''}
          {e.reply === 'WAITING' ? '. Waiting for your answer' : ''}
        </p>
      </div>
      {isLink(e.place) ? (
        <a href={e.place} target="_blank" rel="noopener noreferrer" className={buttonStyles({ size: 'sm' })}>
          Join<span className="sr-only"> {e.title}, in a new tab</span>
        </a>
      ) : null}
    </li>
  );
}

/** For the dashboard: meetings today and in the week after. */
export function ComingUp() {
  const today = companyToday();
  const events = useQuery(eventsBetween(today, shiftDay(today, 7)));
  return (
    <Panel title="Upcoming Meetings" icon={Video} actions={<Link href="/meetings" className="text-sm font-semibold text-primary underline-offset-2 hover:underline">View all <span aria-hidden>→</span></Link>}>
      <QueryView query={events} rows={3}>
        {({ items }) => {
          const ahead = meetingsIn(items);
          return ahead.length ? (
            <ul className="divide-y divide-line py-1">
              {ahead.slice(0, 4).map((e) => (
                <MeetingRow key={e.id} event={e} />
              ))}
              {ahead.length > 4 ? <li className="px-4 py-2.5 text-xs text-muted">And {plural(ahead.length - 4, 'more meeting')} this week</li> : null}
            </ul>
          ) : (
            <EmptyState title="No meetings in the next week." />
          );
        }}
      </QueryView>
    </Panel>
  );
}

const AHEAD = 60;
export function Meetings() {
  const today = companyToday();
  const events = useQuery(eventsBetween(today, shiftDay(today, AHEAD)));
  return (
    <>
      <PageHeader title="Meetings" description="Schedule your meetings, answer invitations and join them." actions={<NewEvent trigger="Schedule meeting" />} />
      <div className="grid items-start gap-3.5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <Panel title="Upcoming Meetings" icon={Video}>
          <QueryView query={events} rows={5}>
            {({ items }) => {
              const ahead = meetingsIn(items);
              return ahead.length ? (
                <ul aria-label="Upcoming meetings" className="divide-y divide-line py-1">
                  {ahead.map((e) => (
                    <MeetingRow key={e.id} event={e} />
                  ))}
                </ul>
              ) : (
                <EmptyState title={`No meetings in the next ${AHEAD} days.`}>Schedule one, and invite the people who should come.</EmptyState>
              );
            }}
          </QueryView>
        </Panel>
        <Panel title="How to hold a call" icon={ExternalLink}>
          <div className="grid gap-3 p-4 text-sm">
            <p>SpotWork does not hold calls itself yet. Put the link of your Teams, Meet or Zoom call under “Where” when you schedule a meeting, and everyone invited gets a Join button.</p>
            <p className="text-muted">A meeting without a link shows its room or address instead.</p>
          </div>
        </Panel>
      </div>
    </>
  );
}
