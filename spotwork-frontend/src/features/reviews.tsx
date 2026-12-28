'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, useDeferredValue, useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { companyToday, formatDate, fullName, shiftDay } from '@/shared/lib/format';
import { useMe } from '@/shared/lib/session';
import { EmptyState, Pager, QueryView, Table } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Checkbox, Field, FormError, Input, Select, Textarea } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Badge, Button, Facts, Notice, PageHeader, Panel, type Tone } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { GiveFeedback } from './feedback';
import { NewKpi, NewObjective } from '@/shared/work/goal-forms';
import { ProgressBar, useRefreshGoals } from '@/shared/work/goal-parts';
import { GoalList, KpiList } from '@/shared/work/goals';

type Review = Schemas['ReviewDto'];
type Performance = Schemas['PersonPerformanceDto'];
const STATES: Record<Schemas['ReviewState'], [name: string, tone: Tone]> = { OPEN: ['Being written', 'warn'], SHARED: ['Shared', 'primary'], ACKNOWLEDGED: ['Read', 'good'] };
const ReviewBadge = ({ state }: { state: Schemas['ReviewState'] }) => <Badge tone={STATES[state][1]}>{STATES[state][0]}</Badge>;
const SUMMARIES: Record<Schemas['ReviewSummary'], string> = { ABOVE: 'More than was expected', MEETS: 'What was expected', BELOW: 'Less than was expected' };
const link = 'font-medium text-primary underline-offset-2 hover:underline';
const Back = ({ href, children }: { href: string; children: string }) => (
  <p className="mb-4 text-sm">
    <Link href={href} className="font-medium text-primary underline">
      {children}
    </Link>
  </p>
);

/** People the reader looks after. In the order of their names, never of their figures. */
export function PeopleGoals() {
  const [search, setSearch] = useState('');
  const [paging, setPaging] = useState({ key: '', page: 1 });
  const term = useDeferredValue(search.trim());
  const page = paging.key === term ? paging.page : 1;
  const people = useQuery({
    queryKey: ['performance', 'people', { term, page }],
    queryFn: () => api<Schemas['LookedAfterPageDto']>('/performance/people', { query: { search: term, page } }),
    placeholderData: keepPreviousData,
  });
  return (
    <Panel>
      <div className="border-b border-line p-4">
        <Field label="Find" className="sm:max-w-sm">
          <Input type="search" placeholder="Name" maxLength={100} value={search} onChange={(e) => setSearch(e.target.value)} />
        </Field>
      </div>
      <QueryView query={people}>
        {(data) =>
          data.items.length ? (
            <>
              <Table caption="People" head={['Person', 'Open goals', 'Progress of goals', 'Last review']}>
                {data.items.map((p) => (
                  <tr key={p.person.id}>
                    <td className="min-w-48">
                      <Link href={`/goals/people/${p.person.id}`} className={link}>
                        {fullName(p.person)}
                      </Link>
                      <p className="text-sm text-muted">{p.person.jobTitle}</p>
                    </td>
                    <td className="tabular-nums">{p.openGoals}</td>
                    <td className="min-w-40">{p.progress === null ? <span className="text-muted">None set</span> : <ProgressBar value={p.progress} label={`Progress of ${fullName(p.person)}`} />}</td>
                    <td className="min-w-40">
                      {p.lastReviewEnd ? formatDate(p.lastReviewEnd) : <span className="text-muted">None yet</span>}
                      {p.openReviewId ? (
                        <Link href={`/goals/reviews/${p.openReviewId}`} className={`block text-sm ${link}`}>
                          One is being written
                        </Link>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </Table>
              <Pager {...data} noun={['person', 'people']} onPage={(next) => setPaging({ key: term, page: next })} />
            </>
          ) : (
            <EmptyState title={term ? 'Nobody matches.' : 'Nobody reports to you.'} />
          )
        }
      </QueryView>
    </Panel>
  );
}

export function Reviews() {
  const me = useMe();
  const [page, setPage] = useState(1);
  const reviews = useQuery({ queryKey: ['performance', 'reviews', page], queryFn: () => api<Schemas['ReviewPageDto']>('/performance/reviews', { query: { page } }), placeholderData: keepPreviousData });
  return (
    <div className="grid grid-cols-1 gap-5">
      <Notice>
        Your own page holds the figures, goals and plans that a review looks at.{' '}
        <Link href={`/goals/people/${me.id}`} className="font-semibold underline">
          Open my page
        </Link>
      </Notice>
      <Panel title="Reviews">
        <QueryView query={reviews}>
          {(data) =>
            data.items.length ? (
              <>
                <ReviewTable reviews={data.items} />
                <Pager {...data} noun={['review', 'reviews']} onPage={setPage} />
              </>
            ) : (
              <EmptyState title="No reviews yet.">A line manager starts one from the page of the person.</EmptyState>
            )
          }
        </QueryView>
      </Panel>
    </div>
  );
}

const ReviewTable = ({ reviews }: { reviews: Schemas['ReviewSummaryDto'][] }) => (
  <Table caption="Reviews" head={['Person', 'Period', 'Written by', 'State']}>
    {reviews.map((r) => (
      <tr key={r.id}>
        <td className="min-w-44">
          <Link href={`/goals/reviews/${r.id}`} className={link}>
            Review of {fullName(r.person)}
          </Link>
        </td>
        <td className="min-w-52">
          {formatDate(r.startDate)} to {formatDate(r.endDate)}
        </td>
        <td className="whitespace-nowrap">{fullName(r.reviewer)}</td>
        <td>
          <ReviewBadge state={r.state} />
        </td>
      </tr>
    ))}
  </Table>
);

const share = (part: number, of: number) => (of ? `${part} of ${of} (${Math.round((part / of) * 100)}%)` : 'None had a due date');
function WorkFacts({ facts: f }: { facts: Schemas['WorkFactsDto'] }) {
  return (
    <>
      <Facts
        items={[
          ['Tasks finished', `${f.finishedTasks}${f.importantTasks ? `, ${f.importantTasks} of them high priority or urgent` : ''}`],
          ['Finished on time', share(f.onTime, f.withDueDate)],
          ['Size of the finished tasks', f.points ? `${f.points} points` : 'No points were set'],
          ['Open now', `${f.openTasks}, ${f.overdueTasks} overdue`],
          ['Held up now', `${f.blockedTasks} blocked`],
          ['Reports that named a blocker', String(f.reportedBlockers)],
          ['Approved leave', `${f.leaveDays} ${f.leaveDays === 1 ? 'day' : 'days'}`],
        ]}
      />
      <p className="border-t border-line px-5 py-4 text-sm text-muted">Counted from {formatDate(f.from)} to {formatDate(f.to)}. The number of tasks says nothing about their quality, their difficulty or the help given to others. Talk about those.</p>
    </>
  );
}

export function PersonGoals({ id }: { id: string }) {
  const today = companyToday();
  const [days, setDays] = useState(90);
  const person = useQuery({
    queryKey: ['performance', 'person', id, days],
    queryFn: () => api<Performance>(`/performance/people/${id}`, { query: { from: shiftDay(today, -days), to: today } }),
    placeholderData: keepPreviousData,
  });
  return (
    <QueryView query={person} rows={8}>
      {(p) => (
        <PersonBody
          person={p}
          period={
            <Select aria-label="Period" className="h-8 w-40 text-sm" value={days} onChange={(e) => setDays(Number(e.target.value))}>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
              <option value={182}>Last half year</option>
              <option value={365}>Last year</option>
            </Select>
          }
        />
      )}
    </QueryView>
  );
}

function PersonBody({ person: p, period }: { person: Performance; period: ReactNode }) {
  const me = useMe();
  const router = useRouter();
  const refresh = useRefreshGoals();
  const own = p.person.id === me.id;
  const today = companyToday();
  const level = 'person' as const;
  return (
    <>
      <Back href={own ? '/goals' : '/goals?view=people'}>Goals and KPIs</Back>
      <PageHeader
        title={fullName(p.person)}
        description={p.person.jobTitle}
        actions={
          <>
            {own ? null : <GiveFeedback to={p.person} />}
            {p.isManager && !p.reviews.some((r) => r.state === 'OPEN') ? (
              <FormDialog
                trigger="Start a review"
                variant="primary"
                title={`Review ${p.person.firstName}`}
                description={`${p.person.firstName} is told, and asked to write how they see it. Neither of you reads the other until it is sent.`}
                submit="Start review"
                onSubmit={async (v) => {
                  const review = await api<Review>('/performance/reviews', { method: 'POST', body: { personId: p.person.id, startDate: v.startDate, endDate: v.endDate } });
                  await refresh();
                  router.push(`/goals/reviews/${review.id}`);
                }}
              >
                <div className="grid grid-cols-2 gap-4">
                  <Field label="From">
                    <Input name="startDate" type="date" required max={today} defaultValue={shiftDay(today, -90)} />
                  </Field>
                  <Field label="To">
                    <Input name="endDate" type="date" required max={today} defaultValue={today} />
                  </Field>
                </div>
              </FormDialog>
            ) : null}
          </>
        }
      />
      <div className="grid grid-cols-1 gap-5">
        <Panel title="What the records say" actions={period}>
          <WorkFacts facts={p.facts} />
        </Panel>
        <Panel title="Open goals" actions={own || p.isManager ? <NewObjective level={level} personId={p.person.id} /> : undefined}>
          {p.objectives.length ? <GoalList goals={p.objectives} /> : <EmptyState title="No open goals." />}
        </Panel>
        <Panel title="KPIs" actions={own || p.isManager ? <NewKpi level={level} personId={p.person.id} /> : undefined}>
          {p.kpis.length ? <KpiList kpis={p.kpis} /> : <EmptyState title="No KPIs yet." />}
        </Panel>
        <Development person={p} />
        <Panel title="Reviews">{p.reviews.length ? <ReviewTable reviews={p.reviews} /> : <EmptyState title="No reviews yet." />}</Panel>
      </div>
    </>
  );
}

function Development({ person: p }: { person: Performance }) {
  const refresh = useRefreshGoals();
  const save = async (path: string, method: 'POST' | 'PATCH' | 'DELETE', body?: object) => {
    await api(`/performance/${path}`, { method, body });
    await refresh();
  };
  return (
    <Panel
      title="Development plan"
      note="what to learn, or do better"
      actions={
        p.canPlan ? (
          <FormDialog trigger="Add to the plan" title="Add to the development plan" submit="Add" onSubmit={(v) => save(`people/${p.person.id}/development`, 'POST', { title: v.title, detail: v.detail, dueDate: v.dueDate || null })}>
            <Field label="What?">
              <Input name="title" required minLength={2} maxLength={200} />
            </Field>
            <Field label="How, and with whose help?">
              <Textarea name="detail" rows={3} maxLength={2000} />
            </Field>
            <Field label="By when?">
              <Input name="dueDate" type="date" />
            </Field>
          </FormDialog>
        ) : undefined
      }
    >
      {p.development.length ? (
        <ul aria-label="Development plan" className="divide-y divide-line">
          {p.development.map((d) => (
            <li key={d.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3">
              <Checkbox
                label={<span className={d.doneAt ? 'text-muted line-through' : 'font-medium'}>{d.title}</span>}
                hint={[d.detail, d.doneAt ? `Done ${formatDate(d.doneAt)}` : d.dueDate ? `By ${formatDate(d.dueDate)}` : ''].filter(Boolean).join('. ') || undefined}
                checked={d.doneAt !== null}
                disabled={!p.canPlan}
                onChange={(e) => void save(`development/${d.id}`, 'PATCH', { done: e.target.checked })}
              />
              {p.canPlan ? <ConfirmButton trigger="Remove" label={`Remove ${d.title}`} variant="ghost" title={`Remove “${d.title}”?`} description="It leaves the plan for both of you." confirm="Remove" onConfirm={() => save(`development/${d.id}`, 'DELETE')} /> : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="Nothing is planned yet." />
      )}
    </Panel>
  );
}

// ---- one review

export function ReviewPage({ id }: { id: string }) {
  const review = useQuery({ queryKey: ['performance', 'review', id], queryFn: () => api<Review>(`/performance/reviews/${id}`) });
  return <QueryView query={review}>{(r) => <ReviewBody review={r} />}</QueryView>;
}

const PARTS = [
  ['quality', 'Quality of the work', 'How good was it? Give examples.'],
  ['context', 'Difficulty, workload and what stood in the way', 'How hard was the work, how much was there, and what held it up?'],
  ['strengths', 'What goes well', 'What should they keep doing?'],
  ['growth', 'What to work on', 'What would help most next?'],
] as const;

function ReviewBody({ review: r }: { review: Review }) {
  const router = useRouter();
  const refresh = useRefreshGoals();
  const act = async (path: string, method: 'POST' | 'DELETE', body?: object) => {
    await api(`/performance/reviews/${r.id}${path}`, { method, body });
    if (method === 'DELETE') router.push('/goals?view=reviews');
    await refresh();
  };
  return (
    <>
      <Back href="/goals?view=reviews">Reviews</Back>
      <PageHeader
        title={`Review of ${fullName(r.person)}`}
        description={
          <span className="flex flex-wrap items-center gap-3">
            <ReviewBadge state={r.state} /> {formatDate(r.startDate)} to {formatDate(r.endDate)}, by {fullName(r.reviewer)}
          </span>
        }
        actions={
          <>
            {r.canWrite ? <ConfirmButton trigger="Cancel review" title="Cancel this review?" description="Everything written in it is deleted, by both of you." confirm="Cancel review" onConfirm={() => act('', 'DELETE')} /> : null}
            {r.canAcknowledge ? (
              <FormDialog trigger="I have read this" variant="primary" title="Confirm that you have read it" description="This does not mean that you agree with all of it. Say so here if you see something differently." submit="Confirm" onSubmit={(v) => act('/acknowledge', 'POST', { reply: v.reply })}>
                <Field label="Your answer">
                  <Textarea name="reply" rows={4} maxLength={2000} />
                </Field>
              </FormDialog>
            ) : null}
          </>
        }
      />
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="grid grid-cols-1 gap-5">
          <Panel title={`In the words of ${r.person.firstName}`}>
            {r.canWriteSelf ? (
              <SelfForm review={r} />
            ) : r.selfText ? (
              <p className="p-5 break-words whitespace-pre-wrap">{r.selfText}</p>
            ) : (
              <EmptyState title={r.state === 'OPEN' ? `${r.person.firstName} has not sent this yet.` : 'Nothing was written.'} />
            )}
          </Panel>
          <Panel title={`In the words of ${r.reviewer.firstName}`}>
            {r.canWrite ? (
              <WriteForm review={r} />
            ) : r.quality === null ? (
              <EmptyState title="This shows once it is shared." />
            ) : (
              <dl className="grid gap-5 p-5">
                {r.summary ? (
                  <div>
                    <dt className="text-sm text-muted">In short</dt>
                    <dd className="font-semibold">{SUMMARIES[r.summary]}</dd>
                  </div>
                ) : null}
                {PARTS.map(([key, name]) =>
                  r[key] ? (
                    <div key={key}>
                      <dt className="text-sm text-muted">{name}</dt>
                      <dd className="mt-0.5 break-words whitespace-pre-wrap">{r[key]}</dd>
                    </div>
                  ) : null,
                )}
              </dl>
            )}
          </Panel>
          {r.acknowledgedAt ? (
            <Panel title={`${r.person.firstName} read it`} note={formatDate(r.acknowledgedAt)}>
              {r.reply ? <p className="p-5 break-words whitespace-pre-wrap">{r.reply}</p> : <EmptyState title="No answer was added." />}
            </Panel>
          ) : null}
        </div>
        <Panel title="What the records say">
          <WorkFacts facts={r.facts} />
        </Panel>
      </div>
    </>
  );
}

function useSending() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

function SelfForm({ review: r }: { review: Review }) {
  const refresh = useRefreshGoals();
  const { busy, error, run } = useSending();
  const [text, setText] = useState(r.selfText ?? '');
  const save = async (send: boolean) => {
    await api(`/performance/reviews/${r.id}/self`, { method: 'POST', body: { text, send } });
    await refresh();
    toast(send ? 'Sent' : 'Draft saved');
  };
  return (
    <div className="grid gap-4 p-5">
      <FormError error={error} />
      <Field label="How do you see this period?" hint="What went well, what was hard, what stood in your way, and what you need. Only you can read the draft.">
        <Textarea rows={8} maxLength={5000} value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" busy={busy} onClick={() => void run(() => save(false))}>
          Save draft
        </Button>
        <ConfirmButton trigger="Send" title={`Send this to ${r.reviewer.firstName}?`} description="It can no longer be changed after that." confirm="Send" tone="primary" onConfirm={() => save(true)} />
      </div>
    </div>
  );
}

function WriteForm({ review: r }: { review: Review }) {
  const refresh = useRefreshGoals();
  const { busy, error, run } = useSending();
  const [draft, setDraft] = useState({ quality: r.quality ?? '', context: r.context ?? '', strengths: r.strengths ?? '', growth: r.growth ?? '', summary: r.summary ?? '' });
  const store = () => api(`/performance/reviews/${r.id}`, { method: 'PATCH', body: { ...draft, summary: draft.summary || null } });
  const save = async () => {
    await store();
    await refresh();
    toast('Draft saved');
  };
  const send = async () => {
    await store();
    await api(`/performance/reviews/${r.id}/share`, { method: 'POST' });
    await refresh();
    toast('Review shared');
  };
  return (
    <div className="grid gap-4 p-5">
      <FormError error={error} />
      {PARTS.map(([key, name, hint]) => (
        <Field key={key} label={name} hint={hint}>
          <Textarea rows={4} maxLength={5000} value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} />
        </Field>
      ))}
      <Field label="In short" hint="Your own judgement. SpotWork never suggests one.">
        <Select value={draft.summary} onChange={(e) => setDraft({ ...draft, summary: e.target.value })}>
          <option value="">Leave it out</option>
          {Object.entries(SUMMARIES).map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </Select>
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" busy={busy} onClick={() => void run(save)}>
          Save draft
        </Button>
        <ConfirmButton trigger={`Share with ${r.person.firstName}`} title={`Share this with ${r.person.firstName}?`} description="They and HR can read it from then on, and it can no longer be changed." confirm="Share review" tone="primary" onConfirm={send} />
      </div>
    </div>
  );
}
