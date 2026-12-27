'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { cn } from '@/shared/lib/cn';
import { companyToday, formatDateTime, formatDay, fullName, latestWorkingDay, plural, shiftDay } from '@/shared/lib/format';
import { addFiles, clearUploads, useUploadsOf } from '@/shared/lib/uploads';
import { EmptyState, Pager, QueryView, Table } from '@/shared/ui/data';
import { DropArea, FileButton, FileList, Uploads } from '@/shared/ui/files';
import { Checkbox, Field, FormError, Select, Textarea } from '@/shared/ui/form';
import { Button, Notice, PageHeader, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { GroupedTasks, ReportDay, type ReportState, ReportStatus } from '@/shared/work/reports';

export const useMyReports = (page = 1, pageSize = 10) =>
  useQuery({
    queryKey: ['reports', 'mine', { page, pageSize }],
    queryFn: () => api<Schemas['MyReportsDto']>('/daily-reports/mine', { query: { page, pageSize } }),
  });

const DAYS_BACK = 7;
const mineHref = (date: string) => `/reports?date=${date}`;
const teamHref = ({ date, state }: { date: string; state?: ReportState }) => `/reports?view=team&date=${date}${state ? `&state=${state}` : ''}`;

export function Reports({ team, date, state }: { team: boolean; date?: string; state?: ReportState }) {
  const mine = useMyReports();
  const views = [
    { name: 'My reports', href: '/reports', current: !team },
    { name: mine.data?.waiting ? `Team (${mine.data.waiting} waiting)` : 'Team', href: '/reports?view=team', current: team },
  ];
  return (
    <>
      <PageHeader title="Daily reports" description="What was done, what is in the way, and what comes next." />
      {mine.data?.overseesOthers ? (
        <nav aria-label="Report views" className="mb-5 border-b border-line">
          <ul className="flex gap-6">
            {views.map((v) => (
              <li key={v.href}>
                <Link
                  href={v.href}
                  aria-current={v.current ? 'page' : undefined}
                  className={cn('block border-b-2 py-2.5', v.current ? 'border-primary font-semibold' : 'border-transparent text-muted hover:text-ink')}
                >
                  {v.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      {team ? (
        <div className="grid gap-6">
          <Waiting />
          <ReportDay date={date ?? latestWorkingDay()} state={state} href={teamHref} />
        </div>
      ) : (
        <Mine date={date} />
      )}
    </>
  );
}

function Mine({ date: requested }: { date?: string }) {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const mine = useMyReports(page);
  const today = companyToday();
  const days = Array.from({ length: DAYS_BACK + 1 }, (_, i) => shiftDay(today, -i));
  const date = requested && days.includes(requested) ? requested : latestWorkingDay(today);
  const missing = mine.data?.missing.map((d) => d.slice(0, 10)) ?? [];
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[2fr_1fr]">
      <div className="grid min-w-0 gap-6">
        <Panel title={date === today ? "Today's report" : `Report for ${formatDay(date)}`}>
          <div className="px-5 pt-5">
            <Field label="Day" className="max-w-xs">
              <Select value={date} onChange={(e) => router.push(mineHref(e.target.value))}>
                {days.map((d) => (
                  <option key={d} value={d}>
                    {formatDay(d)}
                    {d === today ? ', today' : missing.includes(d) ? ', not sent' : ''}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Draft key={date} date={date} />
        </Panel>
      </div>
      <div className="grid min-w-0 gap-6">
        {missing.length ? (
          <Panel title="Not sent">
            <ul className="grid gap-2 p-5">
              {missing.map((d) => (
                <li key={d}>
                  <Link href={mineHref(d)} className="font-medium text-primary underline">
                    {formatDay(d)}
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        ) : null}
        <Panel title="Sent">
          <QueryView query={mine}>
            {(m) =>
              m.items.length ? (
                <>
                  <ul className="divide-y divide-line">
                    {m.items.map((r) => (
                      <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                        <Link href={`/reports/${r.id}`} className="font-medium hover:underline">
                          {formatDay(r.date)}
                        </Link>
                        <ReportStatus status={r.status} />
                      </li>
                    ))}
                  </ul>
                  <Pager {...m} noun={['report', 'reports']} onPage={setPage} />
                </>
              ) : (
                <EmptyState title="You have not sent a report yet." />
              )
            }
          </QueryView>
        </Panel>
      </div>
    </div>
  );
}

function Draft({ date }: { date: string }) {
  const draft = useQuery({
    queryKey: ['reports', 'draft', date],
    queryFn: () => api<Schemas['ReportDraftDto']>('/daily-reports/draft', { query: { date } }),
    // Typing is never replaced by a background refresh.
    refetchOnWindowFocus: false,
    staleTime: Infinity,
    gcTime: 0,
  });
  return (
    <QueryView query={draft} rows={5}>
      {(d) =>
        d.report?.status === 'APPROVED' ? (
          <div className="p-5">
            <Notice tone="good">
              This report has been approved.{' '}
              <Link href={`/reports/${d.report.id}`} className="font-semibold underline">
                Read it
              </Link>
            </Notice>
          </div>
        ) : (
          <ReportForm draft={d} date={date} />
        )
      }
    </QueryView>
  );
}

const MOST_FILES = 20;

function ReportForm({ draft: { report, tasks }, date }: { draft: Schemas['ReportDraftDto']; date: string }) {
  const name = `report:${date}`;
  const { ready, busy } = useUploadsOf(name);
  const [kept, setKept] = useState(report?.files ?? []);
  const take = (files: File[]) => void addFiles(name, files, { most: MOST_FILES - kept.length });
  const router = useRouter();
  const queries = useQueryClient();
  const send = useMutation({
    mutationFn: (body: object) => api<Schemas['ReportDto']>('/daily-reports', { method: 'POST', body }),
    onSuccess: async (sent) => {
      clearUploads(name, sent.files);
      await queries.invalidateQueries({ queryKey: ['reports'], refetchType: 'none' });
      toast('Report sent');
      router.push(`/reports/${sent.id}`);
    },
  });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const listed = data.getAll('tasks');
    send.mutate({
      date,
      ...Object.fromEntries(['summary', 'deliverables', 'blockers', 'plans'].map((name) => [name, data.get(name)])),
      fileIds: [...kept, ...ready].map((f) => f.id),
      leaveOutTaskIds: tasks.map((t) => t.taskId).filter((id) => id && !listed.includes(id)),
    });
  };
  const included = (ref: string) => !report || report.tasks.some((t) => t.ref === ref);
  return (
    <form onSubmit={submit} className="grid gap-5 p-5">
      {report ? (
        <Notice tone={report.status === 'CHANGES_REQUESTED' ? 'warn' : 'primary'}>
          {report.status === 'CHANGES_REQUESTED' && report.reviewer
            ? `${fullName(report.reviewer)} asked for changes: ${report.comments.findLast((c) => c.author?.id === report.reviewer?.id)?.body ?? ''}`
            : `You sent this ${formatDateTime(report.submittedAt)}. You can change it until it is approved.`}
        </Notice>
      ) : null}
      <FormError error={send.error} />
      <Field label="What did you get done?">
        <Textarea name="summary" required minLength={2} maxLength={5000} rows={4} defaultValue={report?.summary} />
      </Field>
      <Field label="What did you deliver?" hint="Finished work, with links to it. Optional.">
        <Textarea name="deliverables" maxLength={5000} defaultValue={report?.deliverables} />
      </Field>
      <Field label="Is anything in your way?" hint="Blockers are shown to everyone who oversees your work. Optional.">
        <Textarea name="blockers" maxLength={5000} defaultValue={report?.blockers} />
      </Field>
      <Field label="What is next?" hint="Your plan for the next working day.">
        <Textarea name="plans" required minLength={2} maxLength={5000} defaultValue={report?.plans} />
      </Field>
      {tasks.length ? (
        <fieldset className="grid gap-4">
          <legend className="mb-1 text-sm font-medium">Tasks to include</legend>
          <GroupedTasks tasks={tasks}>
            {(t) => (
              <Checkbox
                name="tasks"
                value={t.taskId ?? ''}
                defaultChecked={included(t.ref)}
                label={t.title}
                hint={`${t.ref}, ${t.projectName}`}
              />
            )}
          </GroupedTasks>
        </fieldset>
      ) : (
        <p className="text-sm text-muted">No tasks are assigned to you, so none will be listed.</p>
      )}
      <DropArea onFiles={take} className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p>
            <span className="block text-sm font-medium">Files</span>
            <span className="block text-sm text-muted">Choose them, or drop them here. Optional.</span>
          </p>
          <FileButton label="Add files" onFiles={take} />
        </div>
        {kept.length ? (
          <div className="rounded-md border border-line">
            <FileList label="Files already in the report" files={kept} onRemove={(f) => setKept(kept.filter((k) => k.id !== f.id))} />
          </div>
        ) : null}
        <Uploads name={name} />
      </DropArea>
      <Button type="submit" busy={send.isPending} disabled={busy} className="justify-self-start">
        {report ? 'Send again' : 'Send report'}
      </Button>
    </form>
  );
}

/** What this manager has still to read, whatever the day. */
function Waiting() {
  const waiting = useQuery({ queryKey: ['reports', 'waiting'], queryFn: () => api<Schemas['WaitingReportsDto']>('/daily-reports/waiting') });
  if (!waiting.data?.total) return null;
  const { items, total } = waiting.data;
  return (
    <Panel title={`Waiting for you, ${total}`}>
      <Table caption="Reports waiting for your review" head={['Name', 'Day', 'Sent']}>
        {items.map((r) => (
          <tr key={r.id}>
            <td>
              <Link href={`/reports/${r.id}`} className="font-medium whitespace-nowrap text-primary underline">
                {fullName(r.author)}
                <span className="sr-only">, review the report for {formatDay(r.date)}</span>
              </Link>
            </td>
            <td className="whitespace-nowrap">{formatDay(r.date)}</td>
            <td className="whitespace-nowrap">{formatDateTime(r.submittedAt)}</td>
          </tr>
        ))}
      </Table>
      {total > items.length ? <p className="border-t border-line px-5 py-3 text-sm text-muted">Showing the oldest {items.length}.</p> : null}
    </Panel>
  );
}

/** For Home: what this person owes, and what waits for them. */
export function ReportReminder() {
  const mine = useMyReports(1, 1);
  const link = 'font-medium text-primary underline';
  return (
    <Panel title="Daily report">
      <QueryView query={mine} rows={2}>
        {(m) => {
          const latest = m.items[0];
          return (
            <ul className="grid gap-3 p-5">
              {latest?.status === 'CHANGES_REQUESTED' ? (
                <li>
                  Changes were requested to{' '}
                  <Link href={`/reports/${latest.id}`} className={link}>
                    your report for {formatDay(latest.date)}
                  </Link>
                </li>
              ) : null}
              <li>
                {m.dueToday ? (
                  <Link href="/reports" className={link}>
                    Write today&apos;s report
                  </Link>
                ) : latest?.date.slice(0, 10) === companyToday() ? (
                  "You have sent today's report."
                ) : (
                  'Nothing is due today.'
                )}
              </li>
              {m.missing.length ? (
                <li>
                  <Link href={mineHref(m.missing[0]!.slice(0, 10))} className={link}>
                    {plural(m.missing.length, 'earlier report')} not sent
                  </Link>
                </li>
              ) : null}
              {m.waiting ? (
                <li>
                  <Link href="/reports?view=team" className={link}>
                    {plural(m.waiting, 'report')} waiting for your review
                  </Link>
                </li>
              ) : null}
            </ul>
          );
        }}
      </QueryView>
    </Panel>
  );
}
