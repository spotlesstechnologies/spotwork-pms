'use client';

import { Repeat } from 'lucide-react';
import Link from 'next/link';
import { api, type Schemas } from '../lib/api';
import { formatDateTime, sinceThen } from '../lib/format';
import { Avatar } from '../ui/primitives';
import { actorOf, describe } from './history';

type Change = Schemas['WorkActivityDto'];

export const workActivity = (query: { organisationId?: string; projectId?: string; assigneeId?: string; page?: number; pageSize: number }) => ({
  queryKey: ['tasks', 'activity', query],
  queryFn: () => api<Schemas['WorkActivityPageDto']>('/tasks/activity', { query }),
  refetchInterval: 60_000,
});

/** Task pages exist in the workspace only. */
export function ActivityItems({ items, linked }: { items: Change[]; linked?: boolean }) {
  return (
    <ul className="divide-y divide-line">
      {items.map((a) => {
        return (
          <li key={a.id} className="flex gap-2.5 px-4 py-2.5">
            {a.actor && !a.automation ? (
              <Avatar person={a.actor} tinted className="mt-0.5 size-8 text-xs" />
            ) : (
              <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-sunken text-muted">
                <Repeat aria-hidden className="size-4" />
              </span>
            )}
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
