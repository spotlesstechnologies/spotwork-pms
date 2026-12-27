'use client';

import { ArrowRightLeft, CircleCheck, FilePlus2, type LucideIcon, MessageSquare, PencilLine, Plus, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { api, type Schemas } from '../lib/api';
import { cn } from '../lib/cn';
import { formatDateTime, sinceThen } from '../lib/format';
import { actorOf, describe } from './history';

type Change = Schemas['WorkActivityDto'];

export const workActivity = (query: { organisationId?: string; assigneeId?: string; page?: number; pageSize: number }) => ({
  queryKey: ['tasks', 'activity', query],
  queryFn: () => api<Schemas['WorkActivityPageDto']>('/tasks/activity', { query }),
  refetchInterval: 60_000,
});

const ICONS: Record<string, [LucideIcon, string]> = {
  created: [Plus, 'bg-primary-soft text-primary'],
  recurring: [Plus, 'bg-primary-soft text-primary'],
  status: [ArrowRightLeft, 'bg-warn-soft text-warn'],
  comment: [MessageSquare, 'bg-violet-soft text-violet'],
  assignees: [UserPlus, 'bg-primary-soft text-primary'],
  file: [FilePlus2, 'bg-sunken text-ink'],
};

/** Task pages exist in the workspace only. */
export function ActivityItems({ items, linked }: { items: Change[]; linked?: boolean }) {
  return (
    <ul className="divide-y divide-line">
      {items.map((a) => {
        const [Icon, look] = a.finished ? ([CircleCheck, 'bg-good-soft text-good'] as const) : (ICONS[a.field] ?? ([PencilLine, 'bg-sunken text-ink'] as const));
        return (
          <li key={a.id} className="flex gap-3 px-5 py-3">
            <span className={cn('mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full', look)}>
              <Icon aria-hidden className="size-4" />
            </span>
            <div className="min-w-0 text-sm">
              <p className="break-words">
                <span className="font-semibold">{actorOf(a)}</span> {a.finished ? 'finished the task' : describe(a)}
              </p>
              <p className="flex min-w-0 flex-wrap gap-x-1.5 text-muted">
                {linked ? (
                  <Link href={`/tasks/${a.taskRef}`} className="max-w-full truncate font-medium text-ink hover:underline">
                    {a.taskTitle}
                  </Link>
                ) : (
                  <span className="max-w-full truncate font-medium text-ink">{a.taskTitle}</span>
                )}
                <span>{a.projectName},</span>
                <time dateTime={a.createdAt} title={formatDateTime(a.createdAt)}>
                  {sinceThen(a.createdAt)}
                </time>
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
