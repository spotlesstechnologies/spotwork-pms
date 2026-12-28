'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useId, useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { formatDate, fullName, label, plural } from '@/shared/lib/format';
import { Checkbox, FormError } from '@/shared/ui/form';
import { Button } from '@/shared/ui/primitives';
import { useProject } from '@/shared/work/use-project';
import { useRefreshWork } from '@/shared/work/task-form';
import { conversationKey } from './answers';

type Proposal = Schemas['AiProposalDto'];
interface Task {
  title: string;
  description: string;
  type: string;
  priority: string;
  assigneeIds: string[];
  dueDate: string | null;
  estimateHours: number | null;
}
/** As in src/ai/proposals.ts of the API. */
type Data = { projectId: string; tasks: Task[] } & { title: string; effect: string; response: string; likelihood: string; impact: string } & { taskRef: string; body: string; text: string };

const TITLES: Record<Proposal['kind'], string> = { TASKS: 'Suggested tasks', RISK: 'Suggested risk', COMMENT: 'Suggested comment', NOTE: 'Suggested note' };
const ACTIONS: Record<Proposal['kind'], string> = { TASKS: 'Create', RISK: 'Add this risk', COMMENT: 'Post this comment', NOTE: 'Keep as a note' };

export function ProposalCard({ proposal: p, conversationId }: { proposal: Proposal; conversationId: string }) {
  const id = useId();
  const queries = useQueryClient();
  const refreshWork = useRefreshWork();
  const [leftOut, setLeftOut] = useState<number[]>([]);
  const data = p.data as unknown as Data;
  const decide = useMutation({
    mutationFn: (accept: boolean) => api(`/ai/proposals/${p.id}/${accept ? 'accept' : 'decline'}`, { method: 'POST', body: accept ? { leaveOut: leftOut } : undefined }),
    // Also after a refusal: part of it may have been made, or it was decided in another window.
    onSettled: () => Promise.all([queries.invalidateQueries({ queryKey: conversationKey(conversationId) }), queries.invalidateQueries({ queryKey: ['notes'] }), refreshWork()]),
  });
  const waiting = p.state === 'WAITING';
  const chosen = p.kind === 'TASKS' ? data.tasks.length - leftOut.length : 1;
  return (
    <section aria-labelledby={id} className="rounded-md border border-line bg-surface">
      <h3 id={id} className="border-b border-line px-4 py-2.5 font-semibold">
        {TITLES[p.kind]}
      </h3>
      <div className="grid gap-3 p-4">
        {p.kind === 'TASKS' ? (
          <Tasks data={data} waiting={waiting} leftOut={leftOut} onChange={setLeftOut} />
        ) : p.kind === 'RISK' ? (
          <>
            <p className="font-medium break-words">{data.title}</p>
            <Lines of={[['Would do', data.effect], ['Response', data.response], ['Likelihood', label(data.likelihood)], ['Impact', label(data.impact)]]} />
          </>
        ) : (
          <>
            <p className="font-medium break-words">{p.kind === 'COMMENT' ? `On ${data.taskRef}, under your name` : data.title}</p>
            <p className="max-h-72 overflow-y-auto break-words whitespace-pre-wrap" tabIndex={0} role="group" aria-label="What it would say">
              {p.kind === 'COMMENT' ? data.body : data.text}
            </p>
          </>
        )}
        {p.made.length ? (
          <ul aria-label="Made" className="grid gap-1">
            {p.made.map((m) => (
              <li key={m.link + m.label} className="flex items-start gap-2">
                <Check aria-hidden className="mt-1 size-4 shrink-0 text-good" />
                <Link href={m.link} className="min-w-0 font-medium break-words text-primary underline underline-offset-2">
                  {m.label}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
        <FormError error={decide.error} />
        {waiting ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" busy={decide.isPending} disabled={!chosen} onClick={() => decide.mutate(true)}>
              {p.kind === 'TASKS' ? `${ACTIONS.TASKS} ${plural(chosen, 'task')}` : ACTIONS[p.kind]}
            </Button>
            <Button size="sm" variant="ghost" disabled={decide.isPending} onClick={() => decide.mutate(false)}>
              No, thanks
            </Button>
            <span className="text-sm text-muted">Nothing changes until you accept.</span>
          </div>
        ) : p.state === 'DECLINED' ? (
          <p className="text-sm text-muted">You turned this down.</p>
        ) : null}
      </div>
    </section>
  );
}

function Tasks({ data, waiting, leftOut, onChange }: { data: Data; waiting: boolean; leftOut: number[]; onChange: (leftOut: number[]) => void }) {
  const project = useProject(data.projectId).data;
  const people = new Map(project?.members.map((m) => [m.id, fullName(m)]));
  return (
    <>
      <p className="text-sm text-muted">{project ? `For ${project.name}` : 'For a project'}</p>
      <ul aria-label="Tasks" className="grid gap-3">
        {data.tasks.map((t, i) => {
          const facts = [label(t.type), `${label(t.priority)} priority`, t.dueDate && `due ${formatDate(t.dueDate)}`, t.estimateHours && plural(t.estimateHours, 'hour'), ...t.assigneeIds.map((a) => people.get(a))].filter(Boolean).join(', ');
          return (
            <li key={i} className="min-w-0">
              {waiting ? (
                <Checkbox label={<span className="font-medium break-words">{t.title}</span>} hint={facts} checked={!leftOut.includes(i)} onChange={(e) => onChange(e.target.checked ? leftOut.filter((n) => n !== i) : [...leftOut, i])} />
              ) : (
                <>
                  <p className="font-medium break-words">{t.title}</p>
                  <p className="text-sm text-muted">{facts}</p>
                </>
              )}
              {t.description ? (
                <details className={waiting ? 'ml-7' : undefined}>
                  <summary className="cursor-pointer text-sm text-primary">
                    Details<span className="sr-only"> of {t.title}</span>
                  </summary>
                  <p className="mt-1 text-sm break-words whitespace-pre-wrap">{t.description}</p>
                </details>
              ) : null}
            </li>
          );
        })}
      </ul>
    </>
  );
}

const Lines = ({ of }: { of: [string, ReactNode][] }) => (
  <dl className="grid gap-2">
    {of.map(([term, value]) => (
      <div key={term}>
        <dt className="text-sm text-muted">{term}</dt>
        <dd className="break-words whitespace-pre-wrap">{value || 'Not said'}</dd>
      </div>
    ))}
  </dl>
);
