'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, type Schemas } from '../lib/api';
import { formatDate, formatDateTime, fullName } from '../lib/format';
import { EmptyState, QueryView } from '../ui/data';
import { ConfirmButton } from '../ui/dialog';
import { Badge, Facts, PageHeader, Panel } from '../ui/primitives';
import { toast } from '../ui/toast';
import { CheckIn, CloseObjective, EditObjective } from './goal-forms';
import { amount, GoalState, ProgressBar, useRefreshGoals } from './goal-parts';

type Objective = Schemas['ObjectiveDto'];
interface Back {
  name: string;
  href: string;
}
const link = 'font-medium text-primary underline-offset-2 hover:underline';

/** `back` is the page with all goals, where it is not that of the staff app. */
export function GoalPage({ id, back }: { id: string; back?: Back }) {
  const goal = useQuery({ queryKey: ['objectives', 'one', id], queryFn: () => api<Objective>(`/objectives/${id}`) });
  return <QueryView query={goal}>{(g) => <Goal goal={g} back={back ?? { name: 'Goals and KPIs', href: g.level === 'PERSON' ? '/goals' : '/goals?view=company' }} />}</QueryView>;
}

function Goal({ goal: g, back }: { goal: Objective; back: Back }) {
  const refresh = useRefreshGoals();
  const router = useRouter();
  return (
    <>
      <p className="mb-4 text-sm">
        <Link href={back.href} className="font-medium text-primary underline">
          {back.name}
        </Link>
      </p>
      <PageHeader
        title={g.title}
        description={
          <span className="flex flex-wrap items-center gap-3">
            <GoalState goal={g} /> {g.placeName}, {formatDate(g.startDate)} to {formatDate(g.endDate)}
          </span>
        }
        actions={
          g.outcome ? (
            g.canEdit ? (
              <ConfirmButton
                trigger="Open again"
                title="Open this goal again?"
                description="Its progress can then be updated as before."
                confirm="Open again"
                tone="primary"
                onConfirm={async () => {
                  await api(`/objectives/${g.id}/reopen`, { method: 'POST' });
                  await refresh();
                }}
              />
            ) : null
          ) : (
            <>
              {g.canEdit ? <EditObjective key={g.keyResults.map((k) => k.id).join()} goal={g} /> : null}
              {g.canEdit && !g.checkIns.length ? (
                <ConfirmButton
                  trigger="Delete"
                  title="Delete this goal?"
                  description="Nobody has written an update yet, so nothing else is lost."
                  confirm="Delete goal"
                  onConfirm={async () => {
                    await api(`/objectives/${g.id}`, { method: 'DELETE' });
                    router.push(back.href);
                    await refresh();
                    toast('Goal deleted');
                  }}
                />
              ) : null}
              {g.canCheckIn ? (
                <>
                  <CloseObjective goal={g} />
                  <CheckIn goal={g} />
                </>
              ) : null}
            </>
          )
        }
      />
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="grid grid-cols-1 gap-5">
          <Panel title="Key results">
            <ul aria-label="Key results" className="divide-y divide-line">
              {g.keyResults.map((k) => (
                <li key={k.id} className="grid gap-2 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-medium">{k.name}</h3>
                    {k.automatic ? <Badge>Follows {k.projectName ?? 'a project'}</Badge> : null}
                  </div>
                  <ProgressBar value={k.progress} label={`Progress of ${k.name}`} />
                  <p className="text-sm text-muted">
                    Now <strong className="text-ink">{amount(k.current, k.unit)}</strong>, from {amount(k.start, k.unit)} to {amount(k.target, k.unit)}
                    {k.lastCheckInAt ? `. Updated ${formatDateTime(k.lastCheckInAt)}` : ''}
                  </p>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Updates">
            {g.checkIns.length ? (
              <ol aria-label="Updates" className="divide-y divide-line">
                {g.checkIns.map((c) => {
                  const k = g.keyResults.find((x) => x.id === c.keyResultId);
                  return (
                    <li key={c.id} className="px-5 py-4">
                      <p>
                        <span className="font-semibold">{c.author ? fullName(c.author) : 'A former colleague'}</span> set {k?.name ?? 'a key result'} to <strong>{amount(c.value, k?.unit ?? '')}</strong>
                      </p>
                      <p className="text-sm text-muted">{formatDateTime(c.createdAt)}</p>
                      {c.note ? <p className="mt-2 break-words whitespace-pre-wrap">{c.note}</p> : null}
                    </li>
                  );
                })}
              </ol>
            ) : (
              <EmptyState title="Nobody has written an update yet." />
            )}
          </Panel>
        </div>
        <div className="grid grid-cols-1 gap-5">
          <Panel title="About">
            <Facts
              items={[
                ['Overall', `${g.progress}%, the average of its key results`],
                ['Accountable', g.owner ? fullName(g.owner) : null],
                ...(g.why ? [['Why', <span key="why" className="whitespace-pre-wrap">{g.why}</span>] as [string, React.ReactNode]] : []),
                ...(g.closedAt ? [['Closed', formatDate(g.closedAt)] as [string, React.ReactNode]] : []),
                ...(g.closingNote ? [['What was learned', <span key="note" className="whitespace-pre-wrap">{g.closingNote}</span>] as [string, React.ReactNode]] : []),
              ]}
            />
            {g.outcome ? null : <p className="border-t border-line px-5 py-4 text-sm text-muted">On track means at most 10 points behind the time that has passed. At risk means at most 30.</p>}
          </Panel>
          {g.parent || g.children.length ? (
            <Panel title="Connected goals">
              <div className="grid gap-4 p-5">
                {g.parent ? (
                  <div>
                    <p className="text-sm text-muted">Contributes to</p>
                    <Link href={`/goals/${g.parent.id}`} className={link}>
                      {g.parent.title}
                    </Link>
                    <p className="text-sm text-muted">{g.parent.placeName}</p>
                  </div>
                ) : null}
                {g.children.length ? (
                  <div>
                    <p className="text-sm text-muted">Helped by</p>
                    <ul className="grid gap-2">
                      {g.children.map((c) => (
                        <li key={c.id}>
                          <Link href={`/goals/${c.id}`} className={link}>
                            {c.title}
                          </Link>
                          <p className="text-sm text-muted">{c.placeName}</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            </Panel>
          ) : null}
        </div>
      </div>
    </>
  );
}
