'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { companyToday, formatDate, fullName, shiftDay } from '@/shared/lib/format';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { EmptyState, Loading, QueryView, Table } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Checkbox, Field, FormError, Input, Select, Textarea } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Avatar, Badge, Notice, PageHeader, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { ViewSwitch } from '@/shared/work/timeline';
import { days } from '@/shared/work/work-time';
import { PeopleLeave, Years } from '@/shared/work/workforce';
import type { LeaveView } from './workforce-views';
import { StatusBadge } from '@/shared/work/requests';

type Leave = Schemas['LeaveDto'];
type Balance = Schemas['LeaveBalanceDto'];

const VIEWS: Record<LeaveView, { name: string; href: string; about: string }> = {
  mine: { name: 'My leave', href: '/leave', about: 'What you have left this year, and what you asked for.' },
  away: { name: 'Who is away', href: '/leave?view=away', about: 'Agreed leave in the next 30 days. It never says why someone is away.' },
  people: { name: 'My people', href: '/leave?view=people', about: 'What is left for those who report to you or whom you look after.' },
};

const dates = (l: { startDate: string; endDate: string; halfDay: boolean }) =>
  l.startDate === l.endDate ? `${formatDate(l.startDate)}${l.halfDay ? ', half a day' : ''}` : `${formatDate(l.startDate)} to ${formatDate(l.endDate)}`;

const useRefreshLeave = () => {
  const queries = useQueryClient();
  return () => Promise.all(['leave', 'requests', 'attendance', 'timesheets'].map((key) => queries.invalidateQueries({ queryKey: [key] })));
};
const useMyLeave = (year?: number) => useQuery({ queryKey: ['leave', 'mine', { year }], queryFn: () => api<Schemas['MyLeaveDto']>('/leave/mine', { query: { year } }) });

export function LeavePage({ view }: { view: LeaveView }) {
  const organisationId = useOrganisationFilter();
  return (
    <>
      <PageHeader title="Leave" description={VIEWS[view].about} actions={<><ViewSwitch views={Object.values(VIEWS)} current={VIEWS[view].name} /><AskLeave variant="primary" trigger={<><Plus aria-hidden /> Ask for leave</>} /></>} />
      {view === 'mine' ? <Mine /> : view === 'away' ? <Away /> : <PeopleLeave organisationId={organisationId} />}
    </>
  );
}

function Mine() {
  const [year, setYear] = useState(() => Number(companyToday().slice(0, 4)));
  const mine = useMyLeave(year);
  const refresh = useRefreshLeave();
  return (
    <div className="grid grid-cols-1 gap-5">
      <Panel title="What you have left" note={String(year)} actions={<Years year={year} onYear={setYear} />}>
        <QueryView query={mine} rows={2}>
          {({ balances }) =>
            balances.length ? (
              <ul aria-label="Leave left" className="grid gap-px bg-line sm:grid-cols-2 lg:grid-cols-3">
                {balances.map((b) => (
                  <li key={b.type.id} className="bg-surface p-5">
                    <BalanceView balance={b} />
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No kinds of leave are set up yet.">HR can add them in the administration portal.</EmptyState>
            )
          }
        </QueryView>
      </Panel>
      <Panel title="What you asked for" note={String(year)}>
        <QueryView query={mine} rows={3}>
          {({ leave }) =>
            leave.length ? (
              <Table caption="Leave you asked for" head={['Dates', 'Kind', 'Working days', 'Stands', { name: 'Change', cell: <span className="sr-only">Change</span> }]}>
                {leave.map((l) => (
                  <tr key={l.id}>
                    <td className="whitespace-nowrap">
                      <Link href={`/requests/${l.requestId}`} className="font-medium text-primary underline-offset-2 hover:underline">
                        {dates(l)}
                      </Link>
                    </td>
                    <td className="whitespace-nowrap">{l.type.name}</td>
                    <td className="tabular-nums">{l.days}</td>
                    <td>{l.cancelled ? <Badge>Cancelled</Badge> : <StatusBadge status={l.status} />}</td>
                    <td className="text-right">
                      {l.canChange ? <AskLeave trigger="Change and send again" leave={l} /> : null}
                      {l.canCancel ? (
                        <ConfirmButton
                          trigger="Cancel leave"
                          label={`Cancel leave, ${dates(l)}`}
                          title="Cancel this leave?"
                          description="Your days are given back, and whoever approved it is told."
                          confirm="Cancel leave"
                          onConfirm={async () => {
                            await api(`/leave/${l.id}/cancel`, { method: 'POST' });
                            await refresh();
                            toast('Leave cancelled');
                          }}
                        />
                      ) : null}
                    </td>
                  </tr>
                ))}
              </Table>
            ) : (
              <EmptyState title={`You asked for no leave in ${year}.`} />
            )
          }
        </QueryView>
      </Panel>
    </div>
  );
}

function BalanceView({ balance: b }: { balance: Balance }) {
  if (b.left === null) {
    return (
      <>
        <h3 className="font-semibold">{b.type.name}</h3>
        <p className="mt-2 text-muted">No limit{b.type.paid ? '' : ', without pay'}</p>
        {b.taken || b.pending ? <Used balance={b} /> : null}
      </>
    );
  }
  const whole = Math.max(1, (b.allowance ?? 0) + b.adjusted);
  return (
    <>
      <h3 className="font-semibold">{b.type.name}</h3>
      <p className="mt-2">
        <span className="text-3xl font-bold tabular-nums">{b.left}</span>{' '}
        <span className="text-muted">
          of {(b.allowance ?? 0) + b.adjusted} {b.left === 1 ? 'day' : 'days'} left
        </span>
      </p>
      <span aria-hidden className="mt-3 flex h-2 gap-0.5 overflow-hidden rounded-full bg-sunken">
        <span className="bg-primary" style={{ width: `${(b.taken / whole) * 100}%` }} />
        <span className="bg-warn" style={{ width: `${(b.pending / whole) * 100}%` }} />
      </span>
      <Used balance={b} />
    </>
  );
}
const Used = ({ balance: b }: { balance: Balance }) => (
  <p className="mt-2 text-sm text-muted">
    {days(b.taken)} agreed{b.pending ? `, ${days(b.pending)} waiting` : ''}
    {b.adjusted ? `. HR ${b.adjusted > 0 ? 'added' : 'took away'} ${days(Math.abs(b.adjusted))}` : ''}
  </p>
);

function Away() {
  const from = companyToday();
  const away = useQuery({ queryKey: ['leave', 'away', from], queryFn: () => api<Schemas['AwayListDto']>('/leave/away', { query: { from, to: shiftDay(from, 30) } }) });
  return (
    <Panel title="In the next 30 days">
      <QueryView query={away}>
        {({ items }) =>
          items.length ? (
            <ul aria-label="Who is away" className="divide-y divide-line">
              {items.map((a) => (
                <li key={`${a.person.id}|${a.startDate}`} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <Avatar person={a.person} tinted className="size-8 text-xs" />
                  <span className="font-medium">{fullName(a.person)}</span>
                  <span className="text-muted">{dates(a)}</span>
                  {a.startDate.slice(0, 10) <= from ? <Badge tone="primary">Away today</Badge> : null}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Nobody you work with is away." />
          )
        }
      </QueryView>
    </Panel>
  );
}

export function AskLeave({ trigger, variant, leave, open, onOpenChange }: {
  trigger?: ReactNode;
  variant?: 'primary' | 'secondary';
  /** Sent back for changes. */
  leave?: Leave;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const refresh = useRefreshLeave();
  return (
    <FormDialog
      trigger={trigger}
      variant={variant}
      open={open}
      onOpenChange={onOpenChange}
      title={leave ? 'Change your leave' : 'Ask for leave'}
      description="Weekends and public holidays are not counted."
      submit={leave ? 'Send again' : 'Send request'}
      onSubmit={async (v, data) => {
        const sent = await api<Leave>(leave ? `/leave/${leave.id}` : '/leave', {
          method: leave ? 'PATCH' : 'POST',
          body: { typeId: v.typeId, startDate: v.startDate, endDate: v.endDate || v.startDate, halfDay: data.has('halfDay'), note: v.note },
        });
        await refresh();
        toast(`Asked for ${days(sent.days)} of ${sent.type.name.toLowerCase()}`);
      }}
    >
      <LeaveFields leave={leave} />
    </FormDialog>
  );
}

function LeaveFields({ leave }: { leave?: Leave }) {
  const [start, setStart] = useState(leave?.startDate.slice(0, 10) ?? '');
  const [end, setEnd] = useState(leave?.endDate.slice(0, 10) ?? '');
  const mine = useMyLeave(start ? Number(start.slice(0, 4)) : undefined);
  const [typeId, setTypeId] = useState(leave?.type.id ?? '');
  // Kept while the balances of another year load, so that nothing typed is lost.
  const setup = useQuery({ queryKey: ['workforce', 'setup'], queryFn: () => api<Schemas['WorkforceSetupDto']>('/workforce/setup') });
  if (setup.isPending) return <Loading rows={3} />;
  if (setup.isError) return <FormError error={setup.error} />;
  const types = setup.data.leaveTypes.filter((t) => !t.archived);
  if (!types.length) return <Notice tone="warn">No kinds of leave are set up yet. HR can add them in the administration portal.</Notice>;
  const balance = mine.data?.balances.find((b) => b.type.id === typeId);
  return (
    <>
      <Field label="Kind of leave" hint={balance ? (balance.left === null ? 'No limit' : `${days(balance.left)} left in ${mine.data?.year}`) : undefined}>
        <Select name="typeId" required value={typeId} onChange={(e) => setTypeId(e.target.value)}>
          <option value="">Choose one</option>
          {types.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First day">
          <Input type="date" name="startDate" required value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <Field label="Last day">
          <Input type="date" name="endDate" required min={start || undefined} value={end} onChange={(e) => setEnd(e.target.value)} />
        </Field>
      </div>
      {start && start === end ? <Checkbox name="halfDay" label="Half a day" defaultChecked={leave?.halfDay} /> : null}
      <Field label="Note" hint="Optional. Read by whoever decides, and by HR.">
        <Textarea name="note" maxLength={2000} rows={3} />
      </Field>
    </>
  );
}
