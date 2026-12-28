'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { formatDate, plural } from '@/shared/lib/format';
import { EmptyState, QueryView } from '@/shared/ui/data';
import { Field, Input } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Button, Notice, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { type Row, span, TimelineChart, toFlags } from '@/shared/work/timeline';
import { inOrder, tooSoon } from '@/shared/work/timeline-math';
import { useRefreshWork } from '@/shared/work/task-form';

type Task = Schemas['TimelineTaskDto'];

/** One project's tasks from start to due date, and what waits for what. */
export function Timeline({ project: p }: { project: Schemas['ProjectDto'] }) {
  const refresh = useRefreshWork();
  const [editing, setEditing] = useState<Task | null>(null);
  const timeline = useQuery({
    queryKey: ['timeline', p.id],
    queryFn: () => api<Schemas['ProjectTimelineDto']>(`/projects/${p.id}/timeline`),
  });
  return (
    <QueryView query={timeline} rows={6}>
      {({ tasks, milestones, sprints, truncated }) => {
        if (!tasks.length && !milestones.length) {
          return (
            <Panel>
              <EmptyState title="Nothing is planned yet.">Tasks and milestones appear here once they exist.</EmptyState>
            </Panel>
          );
        }
        const ordered = inOrder(tasks);
        const byId = new Map(tasks.map((t) => [t.id, t]));
        const arrows = ordered.flatMap((t) =>
          t.blockedByIds.flatMap((id) => {
            const blocker = byId.get(id);
            return blocker ? [{ from: id, to: t.id, clash: tooSoon(t, blocker) }] : [];
          }),
        );
        const clashes = new Set(arrows.filter((a) => a.clash).map((a) => a.to));
        const rows: Row[] = [
          ...(milestones.length ? [{ id: 'milestones', name: 'Milestones', bars: [], flags: toFlags(milestones) }] : []),
          ...(sprints.length
            ? [{
                id: 'sprints',
                name: 'Sprints',
                bars: sprints.map((s) => ({
                  id: s.id,
                  start: s.startDate.slice(0, 10),
                  end: s.endDate.slice(0, 10),
                  tone: 'band' as const,
                  text: s.name,
                  says: `${s.name}, ${span(s.startDate, s.endDate)}`,
                })),
              }]
            : []),
          ...ordered.map((t): Row => {
            const dated = t.startDate ?? t.dueDate;
            const done = t.status.category === 'DONE';
            const blockers = t.blockedByIds.flatMap((id) => byId.get(id)?.ref ?? []);
            const says = [
              `${t.ref} ${t.title}`,
              dated ? span(t.startDate, t.dueDate) : '',
              done ? 'finished' : t.overdue ? 'overdue' : '',
              blockers.length ? `waits for ${blockers.join(' and ')}` : '',
              clashes.has(t.id) ? 'starts too soon' : '',
            ];
            return {
              id: t.id,
              indent: Boolean(t.parentRef && tasks.some((x) => x.ref === t.parentRef)),
              name: (
                <Link href={`/tasks/${t.ref}`} title={t.title} className="hover:underline">
                  {t.title}
                </Link>
              ),
              detail: `${t.ref}, ${t.status.name}`,
              bars: dated
                ? [{
                    id: t.id,
                    start: dated.slice(0, 10),
                    end: (t.dueDate ?? t.startDate)!.slice(0, 10),
                    tone: done ? 'done' : t.overdue ? 'late' : 'normal',
                    says: `${says.filter(Boolean).join(', ')}${p.canContribute ? '. Change dates' : ''}`,
                    onClick: p.canContribute ? () => setEditing(t) : undefined,
                  }]
                : [],
              instead: dated ? undefined : p.canContribute ? (
                <Button size="sm" variant="secondary" aria-label={`Set dates of ${t.ref} ${t.title}`} onClick={() => setEditing(t)}>
                  Set dates
                </Button>
              ) : (
                'No dates set'
              ),
            };
          }),
        ];
        return (
          <div className="grid gap-4">
            {truncated ? <Notice tone="warn">This project has too many tasks to show them all.</Notice> : null}
            {clashes.size ? (
              <Notice tone="warn">
                {plural(clashes.size, 'task starts', 'tasks start')} before the work {clashes.size === 1 ? 'it waits' : 'they wait'} for is due:{' '}
                {ordered.filter((t) => clashes.has(t.id)).map((t) => t.ref).join(', ')}.
              </Notice>
            ) : null}
            <TimelineChart title="Timeline" rows={rows} arrows={arrows} />
            {editing ? (
              <FormDialog
                key={editing.id}
                open
                onOpenChange={(open) => (open ? undefined : setEditing(null))}
                title={`Dates of ${editing.ref}`}
                description={editing.title}
                submit="Save dates"
                onSubmit={async (v) => {
                  await api(`/tasks/${editing.id}`, { method: 'PATCH', body: { startDate: v.startDate || null, dueDate: v.dueDate || null } });
                  await refresh();
                  toast(v.dueDate ? `${editing.ref} is due ${formatDate(v.dueDate)}` : `${editing.ref} saved`);
                }}
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Starts">
                    <Input type="date" name="startDate" defaultValue={editing.startDate?.slice(0, 10)} />
                  </Field>
                  <Field label="Due">
                    <Input type="date" name="dueDate" defaultValue={editing.dueDate?.slice(0, 10)} />
                  </Field>
                </div>
              </FormDialog>
            ) : null}
          </div>
        );
      }}
    </QueryView>
  );
}
