'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, CircleCheckBig, Flag, Megaphone, RefreshCw, TriangleAlert, UserRoundX } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { formatDate, formatDateTime, fullName, label, plural } from '@/shared/lib/format';
import { EmptyState, Pager, QueryView } from '@/shared/ui/data';
import { Field, Select, Textarea } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Avatar, Badge, Panel, statusTone } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { ActivityItems, workActivity } from '@/shared/work/activity';
import { groupCount, StatCard, useTaskSummary, WorkStatus } from '@/shared/work/summary';
import { useRefreshWork } from '@/shared/work/task-form';
import { WorkloadTable } from '@/shared/work/workload';

type Project = Schemas['ProjectDto'];
const HEALTH = ['ON_TRACK', 'AT_RISK', 'OFF_TRACK'] as const;

export function ProjectOverview({ project: p }: { project: Project }) {
  const scope = { projectId: p.id };
  const summary = useTaskSummary(scope);
  const activity = useQuery(workActivity({ ...scope, pageSize: 6 }));
  const list = (state: string) => `/projects/${p.id}?view=list&state=${state}`;
  const s = summary.data;
  const of = (value: number | undefined) => (summary.isError && !s ? null : value);
  const milestones = p.milestones.filter((m) => !m.completedAt).slice(0, 5);
  return (
    <div className="grid grid-cols-1 gap-3.5">
      <section aria-label="Figures" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard name="In Progress" value={of(groupCount(s, 'IN_PROGRESS'))} href={list('IN_PROGRESS')} icon={RefreshCw} note={s && `${plural(s.dueToday, 'task')} due today`} />
        <StatCard name="Completed" value={of(groupCount(s, 'COMPLETED'))} href={list('COMPLETED')} icon={CircleCheckBig} tone="good" note={s && `${s.completedLately} this week`} />
        <StatCard name="Blocked" value={of(groupCount(s, 'BLOCKED'))} href={list('BLOCKED')} icon={UserRoundX} tone="warn" note="Waiting for something" />
        <StatCard name="Overdue" value={of(s?.overdue)} href={list('OVERDUE')} icon={TriangleAlert} tone="bad" note={s && (s.overdue ? 'Needs attention' : 'Nothing is late')} />
      </section>
      <div className="grid grid-cols-1 items-start gap-3.5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="grid grid-cols-1 gap-3.5">
          <Updates project={p} />
          <Panel title="How the Work Is Shared" note="Open tasks of this project">
            <WorkloadTable projectId={p.id} />
          </Panel>
          <Panel title="Recent Activity" icon={Activity}>
            <QueryView query={activity} rows={4}>
              {(data) => (data.items.length ? <ActivityItems items={data.items} linked /> : <EmptyState title="Nothing has happened yet." />)}
            </QueryView>
          </Panel>
        </div>
        <div className="grid grid-cols-1 gap-3.5">
          <WorkStatus title="Task Overview" scope={scope} href={list} />
          <Panel title="Next Milestones" icon={Flag} actions={<Link href={`/projects/${p.id}?view=milestones`} className="text-sm font-semibold text-primary underline-offset-2 hover:underline">View all <span aria-hidden>→</span></Link>}>
            {milestones.length ? (
              <ul className="divide-y divide-line px-4 py-1">
                {milestones.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <Link href={`/projects/${p.id}?view=list&milestone=${m.id}`} className="min-w-0 truncate font-semibold hover:underline">
                      {m.name}
                    </Link>
                    <span className={m.overdue ? 'whitespace-nowrap text-bad' : 'whitespace-nowrap text-muted'}>
                      {formatDate(m.dueDate)}
                      {m.overdue ? ' (overdue)' : ''}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No milestones ahead." />
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

function Updates({ project: p }: { project: Project }) {
  const queries = useQueryClient();
  const refresh = useRefreshWork();
  const [page, setPage] = useState(1);
  const updates = useQuery({
    queryKey: ['project', p.id, 'updates', page],
    queryFn: () => api<Schemas['ProjectUpdatePageDto']>(`/projects/${p.id}/updates`, { query: { page, pageSize: 3 } }),
  });
  return (
    <Panel
      title="Status Updates"
      icon={Megaphone}
      actions={
        p.canManage && !p.archived ? (
          <FormDialog
            trigger="Write an update"
            title={`How is ${p.name} going?`}
            description="Everyone in the project is told, and the health of the project changes to what you choose."
            submit="Post update"
            onSubmit={async (v) => {
              await api(`/projects/${p.id}/updates`, { method: 'POST', body: v });
              setPage(1);
              await Promise.all([refresh(), queries.invalidateQueries({ queryKey: ['project', p.id, 'updates'] })]);
              toast('Update posted');
            }}
          >
            <Field label="Health">
              <Select name="health" defaultValue={p.health}>
                {HEALTH.map((v) => (
                  <option key={v} value={v}>
                    {label(v)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Update" hint="What went well, what is in the way, and what comes next.">
              <Textarea name="body" required rows={6} maxLength={5000} />
            </Field>
          </FormDialog>
        ) : null
      }
    >
      <QueryView query={updates} rows={3}>
        {(data) =>
          data.items.length ? (
            <>
              <ul aria-label="Status updates" className="divide-y divide-line">
                {data.items.map((u) => (
                  <li key={u.id} className="flex gap-3 px-4 py-3.5">
                    {u.author ? <Avatar person={u.author} tinted className="size-8 text-xs" /> : null}
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                        <strong className="font-semibold">{u.author ? fullName(u.author) : 'A former colleague'}</strong>
                        <span className="text-muted">{formatDateTime(u.createdAt)}</span>
                        <Badge tone={statusTone(u.health)}>{label(u.health)}</Badge>
                      </p>
                      <p className="mt-1.5 text-sm break-words whitespace-pre-wrap">{u.body}</p>
                    </div>
                  </li>
                ))}
              </ul>
              {data.total > data.pageSize ? <Pager {...data} noun={['update', 'updates']} onPage={setPage} /> : null}
            </>
          ) : (
            <EmptyState title="No updates yet.">{p.canManage ? 'Write one so that everybody knows how the project stands.' : null}</EmptyState>
          )
        }
      </QueryView>
    </Panel>
  );
}
