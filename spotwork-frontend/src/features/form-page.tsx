'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { api, download, type Schemas } from '@/shared/lib/api';
import { formatDate, formatDateTime, fullName, plural } from '@/shared/lib/format';
import { EmptyState, Pager, QueryView } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Checkbox, Field, FormError, Input, Textarea } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Button, Notice, PageHeader, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { ViewSwitch } from '@/shared/work/timeline';
import { FormEditor } from './form-editor';
import { type Answers, asked, choicesOf, type Question } from './form-logic';
import { FormStateBadge, KINDS, useRefreshForms } from './forms';

type Form = Schemas['FormDto'];
export type FormView = 'answer' | 'results' | 'answers' | 'edit';

export function FormPage({ id, view }: { id: string; view?: FormView }) {
  const form = useQuery({ queryKey: ['forms', 'one', id], queryFn: () => api<Form>(`/forms/${id}`) });
  return <QueryView query={form}>{(f) => <FormBody form={f} view={view} />}</QueryView>;
}

function FormBody({ form: f, view }: { form: Form; view?: FormView }) {
  const refresh = useRefreshForms();
  const router = useRouter();
  const act = async (path: string, method: 'POST' | 'DELETE', body: object | undefined, done: string) => {
    const result = await api<Form>(`/forms/${f.id}${path}`, { method, body });
    if (method === 'DELETE' || path === '/copy') router.push(method === 'DELETE' ? '/forms?view=managed' : `/forms/${result.id}?view=edit`);
    await refresh();
    toast(done);
  };
  const views = [
    ...(f.canAnswer || !f.canEdit ? [{ key: 'answer' as const, name: 'Answer' }] : []),
    ...(f.canSeeResults ? [{ key: 'results' as const, name: 'Results' }] : []),
    ...(f.canSeeAnswers ? [{ key: 'answers' as const, name: 'Each answer' }] : []),
    ...(f.canEdit ? [{ key: 'edit' as const, name: 'Edit' }] : []),
  ];
  const shown = views.find((v) => v.key === view) ?? (f.state === 'DRAFT' ? views.at(-1) : views[0]);
  return (
    <>
      <p className="mb-4 text-sm">
        <Link href="/forms" className="font-medium text-primary underline">
          Forms and surveys
        </Link>
      </p>
      <PageHeader
        title={f.title}
        description={
          <span className="flex flex-wrap items-center gap-3">
            <FormStateBadge state={f.state} />
            {KINDS[f.kind]} for {f.departmentName ? `${f.departmentName}, ` : ''}
            {f.organisationName}
            {f.closesOn ? `, until ${formatDate(f.closesOn)}` : ''}
          </span>
        }
        actions={
          <>
            {views.length > 1 ? <ViewSwitch views={views.map((v) => ({ name: v.name, href: `/forms/${f.id}?view=${v.key}` }))} current={shown?.name ?? ''} /> : null}
            {f.canEdit ? (
              <>
                {f.state === 'OPEN' ? (
                  <ConfirmButton trigger="Close" title="Close this form?" description="Nobody can answer it any more. You can open it again." confirm="Close form" tone="primary" onConfirm={() => act('/state', 'POST', { state: 'CLOSED' }, 'Form closed')} />
                ) : (
                  <FormDialog trigger="Open" variant="primary" title="Open this form?" description={`Everyone in ${f.departmentName ?? f.organisationName} can answer it from now on.`} submit="Open form" onSubmit={(_, data) => act('/state', 'POST', { state: 'OPEN', tell: data.has('tell') }, 'Form opened')}>
                    <Checkbox name="tell" label="Tell them that it is open" defaultChecked={f.state === 'DRAFT'} />
                  </FormDialog>
                )}
                <ConfirmButton trigger="Copy" title="Copy this form?" description="A draft with the same questions and settings, without the answers." confirm="Copy form" tone="primary" onConfirm={() => act('/copy', 'POST', undefined, 'Form copied')} />
                {f.canEditQuestions ? <ConfirmButton trigger="Delete" title="Delete this form?" description="Nobody has answered it yet." confirm="Delete form" onConfirm={() => act('', 'DELETE', undefined, 'Form deleted')} /> : null}
              </>
            ) : null}
          </>
        }
      />
      {shown?.key === 'edit' ? <FormEditor key={f.id} form={f} /> : shown?.key === 'results' ? <Results form={f} /> : shown?.key === 'answers' ? <EachAnswer form={f} /> : <Answer form={f} />}
    </>
  );
}

function Answer({ form: f }: { form: Form }) {
  const refresh = useRefreshForms();
  const [answers, setAnswers] = useState<Answers>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [sent, setSent] = useState<Schemas['AnsweredDto'] | null>(null);

  if (sent) {
    return (
      <Panel>
        <div role="status" className="grid justify-items-start gap-3 p-6">
          <p className="text-lg font-semibold">Thank you. Your answer has been sent.</p>
          {sent.requestId ? (
            <Link href={`/requests/${sent.requestId}`} className="font-medium text-primary underline">
              Follow what becomes of it
            </Link>
          ) : null}
          {f.showResults ? (
            <Link href={`/forms/${f.id}?view=results`} className="font-medium text-primary underline">
              See what others said
            </Link>
          ) : null}
        </div>
      </Panel>
    );
  }
  if (!f.canAnswer) {
    return (
      <Panel>
        <EmptyState title={f.answered && f.oncePerPerson ? 'You have answered this form.' : f.state === 'OPEN' ? 'This form is not for your part of the company.' : 'This form is closed.'} />
      </Panel>
    );
  }
  const shown = asked(f.questions, answers);
  async function send(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      // Only what is asked now, not what was hidden again.
      const body = Object.fromEntries(shown.flatMap((q) => (answers[q.id] === undefined ? [] : [[q.id, answers[q.id]]])));
      setSent(await api<Schemas['AnsweredDto']>(`/forms/${f.id}/responses`, { method: 'POST', body: { answers: body } }));
      await refresh();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel className="max-w-3xl">
      <form className="grid gap-6 p-5 sm:p-6" onSubmit={(e) => void send(e)}>
        {f.intro ? <p className="whitespace-pre-wrap">{f.intro}</p> : null}
        <Notice tone={f.anonymous ? 'good' : 'primary'}>
          {f.anonymous
            ? 'Anonymous: your name and the time are not kept with your answers. SpotWork only remembers that you have answered. Take care not to write anything that gives you away.'
            : `Your name is kept with your answers. ${f.owner ? fullName(f.owner) : 'The owner of the form'}${f.readers.length ? ` and ${f.readers.map(fullName).join(', ')}` : ''} can read them.`}
          {f.requestType ? ` They become a request of the kind ${f.requestType.name}.` : ''}
        </Notice>
        {shown.map((q) => (
          <QuestionField key={q.id} question={q} value={answers[q.id]} onAnswer={(value) => setAnswers((all) => Object.fromEntries([...Object.entries(all).filter(([id]) => id !== q.id), ...(value === undefined ? [] : [[q.id, value] as const])]))} />
        ))}
        <FormError error={error} />
        <Button type="submit" busy={busy} className="justify-self-start">
          Send
        </Button>
      </form>
    </Panel>
  );
}

function QuestionField({ question: q, value, onAnswer }: { question: Question; value?: Answers[string]; onAnswer: (value?: Answers[string]) => void }) {
  const label = `${q.label}${q.required ? '' : ' (optional)'}`;
  const choices = choicesOf(q);
  if (choices) {
    const several = q.type === 'CHOICES';
    const chosen = Array.isArray(value) ? value : value === undefined ? [] : [String(value)];
    return (
      <fieldset>
        <legend className="font-medium">{label}</legend>
        {q.hint ? <p className="mt-0.5 text-sm text-muted">{q.hint}</p> : null}
        <div className={q.type === 'RATING' ? 'mt-2 flex flex-wrap gap-2' : 'mt-2 grid gap-1'}>
          {choices.map((c) => (
            <label key={c} className={`flex min-h-10 cursor-pointer items-center gap-3 rounded-md px-3 hover:bg-sunken ${q.type === 'RATING' ? 'border border-control has-checked:border-primary has-checked:bg-primary-soft' : ''}`}>
              <input
                type={several ? 'checkbox' : 'radio'}
                name={q.id}
                className="size-4.5 accent-primary"
                // The browser asks for one of a set of circles, but would ask for every box.
                required={q.required && (!several || !chosen.length)}
                checked={chosen.includes(c)}
                onChange={(e) => {
                  if (!several) return onAnswer(q.type === 'RATING' ? Number(c) : c);
                  const next = e.target.checked ? [...chosen, c] : chosen.filter((x) => x !== c);
                  onAnswer(next.length ? next : undefined);
                }}
              />
              {c}
            </label>
          ))}
        </div>
      </fieldset>
    );
  }
  const common = { required: q.required, value: value === undefined ? '' : String(value) };
  return (
    <Field label={label} hint={q.hint || undefined}>
      {q.type === 'LONG_TEXT' ? (
        <Textarea {...common} rows={5} maxLength={5000} onChange={(e) => onAnswer(e.target.value || undefined)} />
      ) : (
        <Input
          {...common}
          type={q.type === 'NUMBER' ? 'number' : q.type === 'DATE' ? 'date' : 'text'}
          step={q.type === 'NUMBER' ? 'any' : undefined}
          maxLength={q.type === 'TEXT' ? 300 : undefined}
          className={q.type === 'TEXT' ? undefined : 'sm:max-w-56'}
          onChange={(e) => onAnswer(e.target.value === '' ? undefined : q.type === 'NUMBER' ? e.target.valueAsNumber : e.target.value)}
        />
      )}
    </Field>
  );
}

function Results({ form: f }: { form: Form }) {
  const results = useQuery({ queryKey: ['forms', 'results', f.id], queryFn: () => api<Schemas['FormResultsDto']>(`/forms/${f.id}/results`) });
  return (
    <QueryView query={results}>
      {(r) => {
        if (!r.responses) return <Panel><EmptyState title="Nobody has answered yet." /></Panel>;
        if (r.shownFrom) {
          return (
            <Panel>
              <EmptyState title={`${plural(r.responses, 'person has', 'people have')} answered.`}>Because this form is anonymous, results show once {r.shownFrom} people have answered.</EmptyState>
            </Panel>
          );
        }
        return (
          <div className="grid grid-cols-1 gap-5">
            <p role="status">
              <strong>{r.responses.toLocaleString('en-GB')}</strong> {r.responses === 1 ? 'answer' : 'answers'}
            </p>
            {f.questions.map((q) => {
              const result = r.questions.find((x) => x.questionId === q.id);
              return result ? <QuestionResult key={q.id} question={q} result={result} /> : null;
            })}
          </div>
        );
      }}
    </QueryView>
  );
}

function QuestionResult({ question: q, result: r }: { question: Question; result: Schemas['QuestionResultDto'] }) {
  return (
    <Panel title={q.label} note={`${r.answered} answered`}>
      <div className="grid gap-4 p-5">
        {r.average === null ? null : (
          <p>
            <span className="text-2xl font-bold tabular-nums">{r.average.toLocaleString('en-GB')}</span> <span className="text-muted">on average, from {r.lowest} to {r.highest}</span>
          </p>
        )}
        {r.counts.length ? (
          <ul aria-label={`Answers to ${q.label}`} className="grid gap-2.5">
            {r.counts.map((c) => {
              const part = r.answered ? Math.round((c.count / r.answered) * 100) : 0;
              return (
                <li key={c.answer} className="grid grid-cols-[minmax(4rem,14rem)_minmax(0,1fr)_6rem] items-center gap-3">
                  <span className="break-words">{c.answer}</span>
                  <span aria-hidden className="h-4">
                    <span className="block h-full min-w-px rounded-r bg-primary" style={{ width: `${part}%` }} />
                  </span>
                  <span className="text-right text-sm whitespace-nowrap tabular-nums">
                    {c.count} <span className="text-muted">({part}%)</span>
                  </span>
                </li>
              );
            })}
          </ul>
        ) : null}
        {r.texts.length ? (
          <ul aria-label={`Written answers to ${q.label}`} className="max-h-96 divide-y divide-line overflow-y-auto" tabIndex={0}>
            {r.texts.map((text, i) => (
              <li key={i} className="py-2.5 break-words whitespace-pre-wrap">
                {q.type === 'DATE' ? formatDate(text) : text}
              </li>
            ))}
          </ul>
        ) : null}
        {!r.counts.length && !r.texts.length && r.average === null ? <p className="text-muted">{r.answered ? 'Written answers are read only by those who run the form.' : 'Nobody answered this one.'}</p> : null}
      </div>
    </Panel>
  );
}

function EachAnswer({ form: f }: { form: Form }) {
  const [page, setPage] = useState(1);
  const answers = useQuery({
    queryKey: ['forms', 'answers', f.id, page],
    queryFn: () => api<Schemas['FormResponsePageDto']>(`/forms/${f.id}/responses`, { query: { page, pageSize: 10 } }),
    placeholderData: keepPreviousData,
  });
  const save = async () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(await download(`/forms/${f.id}/export`));
    link.download = `${f.title.replace(/[^\p{L}\p{N} -]/gu, '')}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  };
  return (
    <Panel
      title="Each answer"
      actions={
        f.responses ? (
          <ConfirmButton
            trigger={<><Download aria-hidden /> Download</>}
            title="Download the answers?"
            description="A file for a spreadsheet. Keep it as carefully as the answers themselves. The audit log says that you took it."
            confirm="Download"
            tone="primary"
            onConfirm={save}
          />
        ) : null
      }
    >
      <QueryView query={answers}>
        {(data) =>
          data.items.length ? (
            <>
              <ol aria-label="Answers" className="divide-y divide-line">
                {data.items.map((r, i) => (
                  <li key={r.id} className="grid gap-3 p-5">
                    <h3 className="font-semibold">
                      {f.anonymous ? `Answer ${(data.page - 1) * data.pageSize + i + 1}` : r.person ? fullName(r.person) : 'A former colleague'}
                      {r.submittedAt ? <span className="ml-2 text-sm font-normal text-muted">{formatDateTime(r.submittedAt)}</span> : null}
                    </h3>
                    <dl className="grid gap-3">
                      {f.questions.flatMap((q) => {
                        const a = r.answers[q.id];
                        return a === undefined ? [] : [
                          <div key={q.id}>
                            <dt className="text-sm text-muted">{q.label}</dt>
                            <dd className="break-words whitespace-pre-wrap">{q.type === 'DATE' ? formatDate(String(a)) : Array.isArray(a) ? a.join(', ') : a}</dd>
                          </div>,
                        ];
                      })}
                    </dl>
                    {r.requestId ? (
                      <Link href={`/requests/${r.requestId}`} className="justify-self-start text-sm font-medium text-primary underline">
                        Open the request
                      </Link>
                    ) : null}
                  </li>
                ))}
              </ol>
              <Pager {...data} noun={['answer', 'answers']} onPage={setPage} />
            </>
          ) : (
            <EmptyState title={f.responses ? 'Answers show once five people have answered.' : 'Nobody has answered yet.'} />
          )
        }
      </QueryView>
    </Panel>
  );
}
