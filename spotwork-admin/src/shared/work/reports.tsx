'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, type ReactNode, useDeferredValue, useState } from 'react';
import { api, type Schemas } from '../lib/api';
import { cn } from '../lib/cn';
import { companyToday, formatDateTime, formatDay, fullName, label, plural, shiftDay } from '../lib/format';
import { useOrganisationFilter } from '../shell/organisation';
import { EmptyState, Pager, QueryView, Table } from '../ui/data';
import { FileList } from '../ui/files';
import { Field, FormError, Input, Textarea } from '../ui/form';
import { FormDialog } from '../ui/form-dialog';
import { Avatar, Badge, Button, buttonStyles, OrgName, PageHeader, Panel, statusTone } from '../ui/primitives';
import { toast } from '../ui/toast';

type Report = Schemas['ReportDto'];
type Day = Schemas['ReportDayDto'];

export const REPORT_STATES = ['WAITING', 'CHANGES_REQUESTED', 'APPROVED', 'MISSING', 'BLOCKED'] as const;
export type ReportState = (typeof REPORT_STATES)[number];

export const ReportStatus = ({ status }: { status: Schemas['ReportStatus'] }) => <Badge tone={statusTone(status)}>{label(status)}</Badge>;

const GROUPS: [Schemas['ReportTaskGroup'], string][] = [
  ['COMPLETED', 'Completed'],
  ['IN_PROGRESS', 'In progress'],
  ['PENDING', 'Not started'],
];
/** Tasks under the three headings of a report. Empty headings are left out. */
export function GroupedTasks<T extends Schemas['ReportTaskDto']>({ tasks, children }: { tasks: T[]; children: (task: T) => ReactNode }) {
  return GROUPS.map(([group, name]) => {
    const rows = tasks.filter((t) => t.group === group);
    return rows.length ? (
      <div key={group}>
        <h3 className="text-sm font-medium text-muted">{name}</h3>
        <ul className="mt-1.5 grid gap-1.5">
          {rows.map((t) => (
            <li key={t.ref}>{children(t)}</li>
          ))}
        </ul>
      </div>
    ) : null;
  });
}

/** One report, for its author and for the people who may read it. */
export function ReportPage({ id, linked, changeHref }: {
  id: string;
  /** Task pages exist in the workspace only. */
  linked?: boolean;
  /** Where its author can change it. */
  changeHref?: (date: string) => string;
}) {
  const report = useQuery({ queryKey: ['reports', 'one', id], queryFn: () => api<Report>(`/daily-reports/${id}`) });
  return (
    <QueryView query={report}>
      {(r) => (
        <>
          <PageHeader
            title={fullName(r.author)}
            description={
              <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span>{formatDay(r.date)}</span>
                <ReportStatus status={r.status} />
                <span>
                  Sent {formatDateTime(r.submittedAt)}
                  {r.late ? ', after the day' : ''}
                </span>
              </span>
            }
            actions={
              r.canEdit && changeHref ? (
                <Link href={changeHref(r.date.slice(0, 10))} className={buttonStyles({ variant: 'secondary', size: 'sm' })}>
                  Change report
                </Link>
              ) : null
            }
          />
          <div className="grid items-start gap-6 lg:grid-cols-[2fr_1fr]">
            <div className="grid min-w-0 gap-6">
              {r.canReview ? <Review key={r.submittedAt} report={r} /> : null}
              <Panel title="Report">
                <dl className="grid gap-5 p-5">
                  <Section term="Done">{r.summary}</Section>
                  <Section term="Delivered">{r.deliverables}</Section>
                  <Section term="Blockers" strong>
                    {r.blockers}
                  </Section>
                  <Section term="Plan for the next working day">{r.plans}</Section>
                </dl>
              </Panel>
              {r.files.length ? (
                <Panel title={`Files, ${r.files.length}`}>
                  <FileList label="Files" files={r.files} />
                </Panel>
              ) : null}
              <Comments report={r} />
            </div>
            <Panel title="Tasks">
              {r.tasks.length || r.hiddenTasks ? (
                <div className="grid gap-5 p-5">
                  <GroupedTasks tasks={r.tasks}>
                    {(t) => (
                      <>
                        {linked && t.taskId ? (
                          <Link href={`/tasks/${t.ref}`} className="font-medium break-words hover:underline">
                            {t.title}
                          </Link>
                        ) : (
                          <span className="font-medium break-words">{t.title}</span>
                        )}
                        <span className="block text-sm text-muted">
                          {t.ref}, {t.projectName}
                        </span>
                      </>
                    )}
                  </GroupedTasks>
                  {r.hiddenTasks ? (
                    <p className="text-sm text-muted">{plural(r.hiddenTasks, 'more task')} in projects you do not have access to.</p>
                  ) : null}
                </div>
              ) : (
                <EmptyState title="No tasks were listed." />
              )}
            </Panel>
          </div>
        </>
      )}
    </QueryView>
  );
}

function Section({ term, strong, children }: { term: string; strong?: boolean; children: string }) {
  return (
    <div>
      <dt className="text-sm text-muted">{term}</dt>
      <dd className={cn('mt-0.5 max-w-prose break-words whitespace-pre-wrap', !children && 'text-muted', children && strong && 'font-medium text-bad')}>
        {children || 'Nothing to report'}
      </dd>
    </div>
  );
}

/** Reads the report again even after a refusal, which often means it has changed. */
const useRefreshReports = () => {
  const queries = useQueryClient();
  return () => queries.invalidateQueries({ queryKey: ['reports'] });
};

function Review({ report: r }: { report: Report }) {
  const refresh = useRefreshReports();
  const review = useMutation({
    mutationFn: (body: object) => api(`/daily-reports/${r.id}/review`, { method: 'POST', body: { ...body, submittedAt: r.submittedAt } }),
  });
  const send = async (body: object, done: string) => {
    await review.mutateAsync(body).finally(refresh);
    toast(done);
  };
  return (
    <Panel title="Your review">
      <div className="grid gap-4 p-5">
        <FormError error={review.error} />
        <p>Approving closes the report. If something is missing, ask for changes and {r.author.firstName} can send it again.</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" busy={review.isPending} onClick={() => void send({ decision: 'APPROVED' }, 'Report approved').catch(() => {})}>
            Approve
          </Button>
          <FormDialog
            trigger="Ask for changes"
            title="Ask for changes"
            submit="Send"
            onSubmit={(v) => send({ decision: 'CHANGES_REQUESTED', comment: v.comment }, 'Changes requested')}
          >
            <Field label="What should change?">
              <Textarea name="comment" required maxLength={5000} />
            </Field>
          </FormDialog>
        </div>
      </div>
    </Panel>
  );
}

function Comments({ report: r }: { report: Report }) {
  const refresh = useRefreshReports();
  const [body, setBody] = useState('');
  const add = useMutation({
    mutationFn: () => api(`/daily-reports/${r.id}/comments`, { method: 'POST', body: { body } }),
    onSuccess: async () => {
      setBody('');
      await refresh();
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    add.mutate();
  };
  return (
    <Panel title="Comments">
      {r.comments.length ? (
        <ul className="divide-y divide-line">
          {r.comments.map((c) => (
            <li key={c.id} className="flex gap-3 px-5 py-4">
              {c.author ? <Avatar person={c.author} /> : null}
              <div className="min-w-0 flex-1">
                <p className="text-sm">
                  <span className="font-semibold">{c.author ? fullName(c.author) : 'Former colleague'}</span>{' '}
                  <span className="text-muted">{formatDateTime(c.createdAt)}</span>
                </p>
                <p className="mt-1 break-words whitespace-pre-wrap">{c.body}</p>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No comments yet." />
      )}
      <form onSubmit={submit} className="grid justify-items-end gap-3 border-t border-line p-5">
        <Field label="Add a comment" className="w-full">
          <Textarea required maxLength={5000} value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
        <FormError error={add.error} />
        <Button type="submit" busy={add.isPending}>
          Comment
        </Button>
      </form>
    </Panel>
  );
}

/** One day across everyone the reader oversees. Every figure filters the list below it. */
export function ReportDay({ date, state, href }: {
  date: string;
  state?: ReportState;
  /** This screen for another day or filter. */
  href: (query: { date: string; state?: ReportState }) => string;
}) {
  const router = useRouter();
  const organisationId = useOrganisationFilter();
  const day = useQuery({
    queryKey: ['reports', 'day', { date, organisationId }],
    queryFn: () => api<Day>('/daily-reports/day', { query: { date, organisationId } }),
    placeholderData: keepPreviousData,
  });
  const button = buttonStyles({ variant: 'secondary' });
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Day">
          <Input
            type="date"
            className="w-44"
            max={companyToday()}
            value={date}
            onChange={(e) => e.target.value && router.push(href({ date: e.target.value, state }))}
          />
        </Field>
        <Link href={href({ date: shiftDay(date, -1), state })} className={button}>
          Day before
        </Link>
        {date < companyToday() ? (
          <Link href={href({ date: shiftDay(date, 1), state })} className={button}>
            Day after
          </Link>
        ) : null}
        <p className="flex h-10 items-center font-medium">{formatDay(date)}</p>
      </div>
      <Panel title="Reports">
        <QueryView query={day} rows={2}>
          {(d) => <Figures day={d} date={date} state={state} href={href} />}
        </QueryView>
        <People key={`${date}|${state}|${organisationId}`} date={date} state={state} organisationId={organisationId} />
      </Panel>
      {day.data?.blockers.length ? (
        <Panel title="What is holding people up">
          <ul className="divide-y divide-line">
            {day.data.blockers.map((b) => (
              <li key={b.reportId} className="px-5 py-4">
                <p className="text-sm">
                  <Link href={`/reports/${b.reportId}`} className="font-semibold hover:underline">
                    {fullName(b.author)}
                  </Link>
                  <span className="text-muted">, {b.organisationName}</span>
                </p>
                <p className="mt-1 max-w-prose break-words whitespace-pre-wrap">{b.text}</p>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
      {(day.data?.byOrganisation.length ?? 0) > 1 ? (
        <Panel title="By organisation">
          <Table caption="Daily reports by organisation" head={['Organisation', 'People', 'Sent', 'Not sent', 'Waiting', 'With blockers']}>
            {day.data!.byOrganisation.map((o) => (
              <tr key={o.id} className="tabular-nums">
                <td>
                  <OrgName org={o} />
                </td>
                <td>{o.people}</td>
                <td>{o.sent}</td>
                <td>{o.missing}</td>
                <td>{o.waiting}</td>
                <td>{o.blocked}</td>
              </tr>
            ))}
          </Table>
        </Panel>
      ) : null}
    </div>
  );
}

function Figures({ day: d, date, state, href }: { day: Day; date: string; state?: ReportState; href: Parameters<typeof ReportDay>[0]['href'] }) {
  const figures: [string, number, ReportState | undefined][] = [
    ['Everyone', d.people, undefined],
    [date < companyToday() ? 'Not sent' : 'Not sent yet', d.missing, 'MISSING'],
    ['Waiting for review', d.waiting, 'WAITING'],
    ['Changes requested', d.changesRequested, 'CHANGES_REQUESTED'],
    ['Approved', d.approved, 'APPROVED'],
    ['With blockers', d.blocked, 'BLOCKED'],
  ];
  return (
    <ul aria-label="Show" className="grid grid-cols-2 gap-px border-b border-line bg-line sm:grid-cols-3 lg:grid-cols-6">
      {figures.map(([name, value, key]) => (
        <li key={name} className="flex bg-surface">
          <Link
            href={href({ date, state: key })}
            scroll={false}
            aria-current={key === state ? 'true' : undefined}
            className={cn('flex-1 border-b-3 px-5 py-4 hover:bg-sunken', key === state ? 'border-primary' : 'border-transparent')}
          >
            <span className="block text-sm text-muted">{name}</span>
            <span className="text-2xl font-bold tabular-nums">{value}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function People({ date, state, organisationId }: { date: string; state?: ReportState; organisationId: string }) {
  const [search, setSearch] = useState('');
  const term = useDeferredValue(search.trim());
  const [paging, setPaging] = useState({ term: '', page: 1 });
  const page = paging.term === term ? paging.page : 1;
  const people = useQuery({
    queryKey: ['reports', 'people', { date, state, organisationId, term, page }],
    queryFn: () => api<Schemas['PersonDayPageDto']>('/daily-reports', { query: { date, state, organisationId, search: term, page } }),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <div className="max-w-md p-5">
        <Field label="Find someone">
          <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
        </Field>
      </div>
      <QueryView query={people} rows={6}>
        {(data) =>
          data.items.length ? (
            <>
              <Table caption="People and their reports" head={['Name', 'Organisation', 'Report', 'Sent']}>
                {data.items.map(({ person, organisationName, report }) => (
                  <tr key={person.id}>
                    <td>
                      {report ? (
                        <Link href={`/reports/${report.id}`} className="font-medium whitespace-nowrap text-primary underline">
                          {fullName(person)}
                          <span className="sr-only">, read the report</span>
                        </Link>
                      ) : (
                        <span className="font-medium whitespace-nowrap">{fullName(person)}</span>
                      )}
                      <span className="block text-sm text-muted">{person.jobTitle}</span>
                    </td>
                    <td className="whitespace-nowrap">{organisationName}</td>
                    <td>
                      {report ? (
                        <span className="flex flex-wrap gap-1.5">
                          <ReportStatus status={report.status} />
                          {report.hasBlockers ? <Badge tone="bad">Blocked</Badge> : null}
                        </span>
                      ) : (
                        <span className="text-muted">Not sent</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap">
                      {report ? `${formatDateTime(report.submittedAt)}${report.late ? ' (late)' : ''}` : null}
                    </td>
                  </tr>
                ))}
              </Table>
              <Pager {...data} noun={['person', 'people']} onPage={(n) => setPaging({ term, page: n })} />
            </>
          ) : (
            <EmptyState title={state || term ? 'Nobody matches.' : 'No reports are expected for this day.'} />
          )
        }
      </QueryView>
    </>
  );
}
