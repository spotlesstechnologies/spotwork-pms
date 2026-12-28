'use client';

import { useQuery } from '@tanstack/react-query';
import { GitCommitHorizontal, GitPullRequest } from 'lucide-react';
import { api, type Schemas } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { Badge, Panel, type Tone } from '../ui/primitives';

const STATES: Record<string, [string, Tone]> = { open: ['Open', 'primary'], merged: ['Merged', 'violet'], closed: ['Closed', 'neutral'] };

/** Only there when there is something, since most tasks have nothing to do with code. */
export function TaskCode({ task }: { task: Schemas['TaskDto'] }) {
  const code = useQuery({ queryKey: ['task-code', task.id], queryFn: () => api<Schemas['CodeLinkListDto']>(`/integrations/tasks/${task.id}/code`) });
  if (!code.data?.items.length) return null;
  return (
    <Panel title="Code">
      <ul aria-label="Code" className="divide-y divide-line">
        {code.data.items.map((c) => {
          const Icon = c.kind === 'COMMIT' ? GitCommitHorizontal : GitPullRequest;
          const state = STATES[c.state];
          return (
            <li key={c.id} className="flex items-start gap-3 px-5 py-3">
              <Icon aria-hidden className="mt-1 size-4 shrink-0 text-muted" />
              <div className="min-w-0 grow">
                <a href={c.url} target="_blank" rel="noopener noreferrer" className="font-medium break-words text-primary underline">
                  {c.title}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
                <p className="text-sm break-words text-muted">
                  {c.kind === 'COMMIT' ? `Commit ${c.ref.slice(0, 7)}` : `Request ${c.ref}`} in {c.repository}{c.author ? ` by ${c.author}` : ''}, {formatDateTime(c.at)}
                </p>
              </div>
              {state ? <Badge tone={state[1]}>{state[0]}</Badge> : null}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
