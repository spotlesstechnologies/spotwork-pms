'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, GripVertical, Plus, Trash2 } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { cn } from '@/shared/lib/cn';
import { fullName } from '@/shared/lib/format';
import { useCan } from '@/shared/lib/session';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Checkbox, Field, FormError, Input, Select, Textarea } from '@/shared/ui/form';
import { Button, Notice, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { choicesOf, moved, newId, type Question, sound } from './form-logic';
import { useRefreshForms } from './forms';

type Form = Schemas['FormDto'];

export const TYPES: Record<Schemas['QuestionType'], string> = {
  TEXT: 'Short text',
  LONG_TEXT: 'Long text',
  CHOICE: 'One of several answers',
  CHOICES: 'Several answers',
  YES_NO: 'Yes or no',
  RATING: 'From 1 to 5',
  NUMBER: 'Number',
  DATE: 'Date',
};
const MOST = 60;

export function FormEditor({ form: f }: { form: Form }) {
  return (
    <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <Questions form={f} />
      <Settings form={f} />
    </div>
  );
}

function Questions({ form: f }: { form: Form }) {
  const refresh = useRefreshForms();
  const [questions, setQuestions] = useState<Question[]>(f.questions);
  const [saved, setSaved] = useState<Question[]>(f.questions);
  const [dragged, setDragged] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const unsaved = questions !== saved;

  // The browser asks before the page is left with changes on it.
  useEffect(() => {
    if (!unsaved) return;
    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', stay);
    return () => window.removeEventListener('beforeunload', stay);
  }, [unsaved]);

  const change = (id: string, to: Partial<Question>) => setQuestions(sound(questions.map((q) => (q.id === id ? { ...q, ...to } : q))));
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const tidy = questions.map((q) => ({ ...q, options: q.options.map((o) => o.trim()).filter(Boolean) }));
      await api(`/forms/${f.id}`, { method: 'PATCH', body: { questions: tidy } });
      setSaved(questions);
      await refresh();
      toast('Questions saved');
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  if (!f.canEditQuestions) {
    return (
      <Panel title="Questions">
        <div className="grid gap-4 p-5">
          <Notice>People have answered, so the questions stay as they are. Make a copy to ask something else.</Notice>
          <ol className="grid list-decimal gap-2 pl-5">
            {f.questions.map((q) => (
              <li key={q.id}>
                {q.label} <span className="text-muted">({TYPES[q.type].toLowerCase()})</span>
              </li>
            ))}
          </ol>
        </div>
      </Panel>
    );
  }
  return (
    <Panel title="Questions" note={unsaved ? 'Not saved yet' : undefined}>
      <form className="grid gap-4 p-5" onSubmit={(e) => void save(e)}>
        {questions.length ? (
          <ol aria-label="Questions" className="grid gap-4">
            {questions.map((q, i) => (
              <li
                key={q.id}
                onDragOver={(e) => (dragged && dragged !== q.id ? e.preventDefault() : undefined)}
                onDrop={(e) => {
                  e.preventDefault();
                  setQuestions(moved(questions, questions.findIndex((x) => x.id === dragged), i));
                  setDragged(null);
                }}
                className={cn('rounded-lg border border-line p-4', dragged === q.id && 'opacity-50', dragged && dragged !== q.id && 'border-dashed border-primary')}
              >
                <div className="mb-3 flex flex-wrap items-center gap-1">
                  <span
                    draggable
                    aria-hidden
                    title="Drag to another place"
                    className="cursor-grab p-1 text-muted"
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', q.label);
                      setDragged(q.id);
                    }}
                    onDragEnd={() => setDragged(null)}
                  >
                    <GripVertical className="size-5" />
                  </span>
                  <h3 className="mr-auto font-semibold">Question {i + 1}</h3>
                  <Button size="icon" variant="ghost" disabled={i === 0} aria-label={`Move question ${i + 1} up`} onClick={() => setQuestions(moved(questions, i, i - 1))}>
                    <ArrowUp aria-hidden />
                  </Button>
                  <Button size="icon" variant="ghost" disabled={i === questions.length - 1} aria-label={`Move question ${i + 1} down`} onClick={() => setQuestions(moved(questions, i, i + 1))}>
                    <ArrowDown aria-hidden />
                  </Button>
                  <Button size="icon" variant="ghost" aria-label={`Remove question ${i + 1}`} onClick={() => setQuestions(sound(questions.filter((x) => x !== q)))}>
                    <Trash2 aria-hidden />
                  </Button>
                </div>
                <QuestionEditor question={q} earlier={questions.slice(0, i)} change={(to) => change(q.id, to)} />
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-muted">No questions yet.</p>
        )}
        <FormError error={error} />
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            disabled={questions.length >= MOST}
            onClick={() => setQuestions([...questions, { id: newId(questions), type: 'TEXT', label: '', hint: '', required: true, options: [], showIf: null }])}
          >
            <Plus aria-hidden /> Add a question
          </Button>
          <Button type="submit" busy={busy} disabled={!unsaved}>
            Save questions
          </Button>
        </div>
      </form>
    </Panel>
  );
}

function QuestionEditor({ question: q, earlier, change }: { question: Question; earlier: Question[]; change: (to: Partial<Question>) => void }) {
  const chosen = q.type === 'CHOICE' || q.type === 'CHOICES';
  const possible = earlier.filter(choicesOf);
  const on = possible.find((e) => e.id === q.showIf?.questionId);
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_16rem]">
        <Field label="Question">
          <Input required minLength={2} maxLength={300} value={q.label} onChange={(e) => change({ label: e.target.value })} />
        </Field>
        <Field label="Answered with">
          <Select
            value={q.type}
            onChange={(e) => {
              const type = e.target.value as Question['type'];
              const hasOptions = type === 'CHOICE' || type === 'CHOICES';
              change({ type, options: hasOptions ? (q.options.length ? q.options : ['', '']) : [] });
            }}
          >
            {Object.entries(TYPES).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {chosen ? (
        <Field label="Answers to choose from" hint="One on each line, at least two.">
          <Textarea required rows={Math.max(3, q.options.length + 1)} value={q.options.join('\n')} onChange={(e) => change({ options: e.target.value.split('\n').slice(0, 20).map((o) => o.slice(0, 200)) })} />
        </Field>
      ) : null}
      <Field label="Explanation" hint="Optional. Shown under the question.">
        <Input maxLength={300} value={q.hint} onChange={(e) => change({ hint: e.target.value })} />
      </Field>
      <Checkbox label="Must be answered" checked={q.required} onChange={(e) => change({ required: e.target.checked })} />
      {possible.length ? (
        <div className="grid gap-3">
          <Field label="Ask it">
            <Select
              value={q.showIf?.questionId ?? ''}
              onChange={(e) => {
                const next = possible.find((x) => x.id === e.target.value);
                change({ showIf: next ? { questionId: next.id, answers: [choicesOf(next)![0]!] } : null });
              }}
            >
              <option value="">Always</option>
              {possible.map((x) => (
                <option key={x.id} value={x.id}>
                  Depending on “{x.label || 'a question without words'}”
                </option>
              ))}
            </Select>
          </Field>
          {on && q.showIf ? (
            <fieldset>
              <legend className="text-sm font-medium">When the answer is</legend>
              <div className="flex flex-wrap gap-x-5">
                {choicesOf(on)!.filter(Boolean).map((a) => (
                  <Checkbox
                    key={a}
                    label={a}
                    checked={q.showIf!.answers.includes(a)}
                    onChange={(e) => {
                      const answers = e.target.checked ? [...q.showIf!.answers, a] : q.showIf!.answers.filter((x) => x !== a);
                      // At least one stays; "Always" is chosen above.
                      if (answers.length) change({ showIf: { questionId: on.id, answers } });
                    }}
                  />
                ))}
              </div>
            </fieldset>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function Settings({ form: f }: { form: Form }) {
  const refresh = useRefreshForms();
  const can = useCan();
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const kinds = useQuery({ queryKey: ['forms', 'templates'], queryFn: () => api<Schemas['FormTemplateListDto']>('/forms/templates'), enabled: can('form.manage') });
  const people = useQuery({ queryKey: ['employees', 'picker', { organisationId: undefined }], queryFn: () => api<Schemas['EmployeePageDto']>('/employees', { query: { pageSize: 100 } }), enabled: can('employee.read') });
  const known = [...new Map([...f.readers, ...(people.data?.items ?? [])].filter((p) => p.id !== f.owner?.id).map((p) => [p.id, p])).values()];
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (name: string) => ((data.get(name) as string | null) ?? '').trim();
    setBusy(true);
    setError(null);
    try {
      await api(`/forms/${f.id}`, {
        method: 'PATCH',
        body: {
          title: text('title'),
          intro: text('intro'),
          closesOn: text('closesOn') || null,
          oncePerPerson: data.has('oncePerPerson'),
          ...(f.isOwner ? { showResults: data.has('showResults'), requestTypeId: text('requestTypeId') || null, readerIds: data.getAll('readerIds') } : {}),
          ...(f.state === 'DRAFT' ? { anonymous: data.has('anonymous') } : {}),
        },
      });
      await refresh();
      toast('Settings saved');
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  const type = f.requestType;
  return (
    <Panel title="Settings">
      <form className="grid gap-4 p-5" onSubmit={(e) => void save(e)}>
        <Field label="Title">
          <Input name="title" required minLength={3} maxLength={160} defaultValue={f.title} />
        </Field>
        <Field label="Introduction" hint="Optional">
          <Textarea name="intro" rows={3} maxLength={2000} defaultValue={f.intro} />
        </Field>
        <Field label="Last day to answer" hint="Optional">
          <Input type="date" name="closesOn" defaultValue={f.closesOn?.slice(0, 10)} />
        </Field>
        <div>
          <Checkbox name="anonymous" label="Anonymous" hint={f.state === 'DRAFT' ? 'No name or time is kept. Results show once five people have answered. It cannot change after the form opens.' : 'Settled when the form opened.'} disabled={f.state !== 'DRAFT'} defaultChecked={f.anonymous} />
          <Checkbox name="oncePerPerson" label="One answer from each person" defaultChecked={f.oncePerPerson} />
          <Checkbox name="showResults" label="Show the results to those who answered" hint="Only the figures, never names or written answers." disabled={!f.isOwner} defaultChecked={f.showResults} />
        </div>
        <Field label="Turn each answer into" hint="It then goes to the approvers of that kind. Not possible for an anonymous form.">
          <Select name="requestTypeId" disabled={!f.isOwner} key={kinds.isSuccess ? 'ready' : 'loading'} defaultValue={type?.id ?? ''}>
            <option value="">Nothing more</option>
            {[...(type && !kinds.data?.requestTypes.some((k) => k.id === type.id) ? [type] : []), ...(kinds.data?.requestTypes ?? [])].map((k) => (
              <option key={k.id} value={k.id}>
                A request: {k.name}
              </option>
            ))}
          </Select>
        </Field>
        <fieldset>
          <legend className="text-sm font-medium">Who else reads the answers</legend>
          <p className="text-sm text-muted">{f.owner ? fullName(f.owner) : 'Nobody'} owns the form and always can. No role opens them.</p>
          {f.isOwner ? null : (
            <div className="mt-2 grid justify-items-start gap-2">
              <p className="text-sm">Only the owner can change who sees the answers. If they have left the company, you can take over the form. The audit log will say so.</p>
              <ConfirmButton
                trigger="Take over this form"
                title="Take over this form?"
                description="You can then read every answer. It is possible only when its owner has left, and it is written in the audit log."
                confirm="Take over"
                tone="primary"
                onConfirm={async () => {
                  await api(`/forms/${f.id}/take-over`, { method: 'POST' });
                  await refresh();
                }}
              />
            </div>
          )}
          <div className="mt-2 max-h-56 overflow-y-auto rounded-md border border-line px-3 py-1" tabIndex={0} role="group" aria-label="People">
            {known.map((p) => (
              <Checkbox key={p.id} disabled={!f.isOwner} name="readerIds" value={p.id} label={fullName(p)} defaultChecked={f.readers.some((r) => r.id === p.id)} />
            ))}
          </div>
        </fieldset>
        <FormError error={error} />
        <Button type="submit" busy={busy} className="justify-self-start">
          Save settings
        </Button>
      </form>
    </Panel>
  );
}
