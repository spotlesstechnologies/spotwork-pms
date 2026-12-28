'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquarePlus, SendHorizontal, Sparkles, Square } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { cn } from '@/shared/lib/cn';
import { formatDate, plural } from '@/shared/lib/format';
import { EmptyState, QueryView } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Field, FormError, Input, Textarea } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Button, buttonStyles, Notice, PageHeader, Panel } from '@/shared/ui/primitives';
import { type About, aboutHref, aboutName, STARTERS } from './about';
import { ask, conversationKey, type Live, NEW, useAnswers } from './answers';
import { AnswerText } from './answer-text';
import { ProposalCard } from './proposal';

type Message = Schemas['AiMessageDto'];

export const useAiStatus = () => useQuery({ queryKey: ['ai', 'status'], queryFn: () => api<Schemas['AiStatusDto']>('/ai/status'), staleTime: 60_000 });

/** Only where it can be used. */
export function AskAbout({ about }: { about: About }) {
  const status = useAiStatus();
  if (status.data?.state !== 'READY') return null;
  return (
    <Link href={aboutHref(about)} className={buttonStyles({ variant: 'secondary', size: 'sm' })}>
      <Sparkles aria-hidden /> Ask SpotWork AI
    </Link>
  );
}

export function Assistant({ id, about }: { id?: string; about?: About }) {
  const status = useAiStatus();
  return (
    <>
      <PageHeader title="SpotWork AI" description="Finds things, summarises work and drafts tasks. It sees only what you can open, and changes nothing without you." />
      <QueryView query={status}>
        {(s) => (
          <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[17rem_minmax(0,1fr)]">
            <Conversations current={id} />
            <div className="grid min-w-0 gap-4">
              {s.state === 'READY' ? null : (
                <Notice tone="warn">
                  {s.state === 'OFF' ? 'SpotWork AI is turned off. An administrator can turn it on in the admin portal.' : 'SpotWork AI is not set up yet. It needs a key from Anthropic on the server, and an administrator to turn it on.'}
                </Notice>
              )}
              {id ? <Conversation id={id} status={s} /> : s.state === 'READY' ? <Start about={about} status={s} /> : null}
            </div>
          </div>
        )}
      </QueryView>
    </>
  );
}

function Conversations({ current }: { current?: string }) {
  const list = useQuery({ queryKey: ['ai', 'conversations'], queryFn: () => api<Schemas['AiConversationListDto']>('/ai/conversations') });
  return (
    <Panel
      title="My conversations"
      actions={
        current ? (
          <Link href="/assistant" className={buttonStyles({ variant: 'secondary', size: 'sm' })}>
            <MessageSquarePlus aria-hidden /> New
          </Link>
        ) : null
      }
    >
      <QueryView query={list} rows={3}>
        {({ items }) =>
          items.length ? (
            <nav aria-label="My conversations" className="max-h-64 overflow-y-auto xl:max-h-[calc(100dvh-20rem)]">
              <ul className="grid gap-0.5 p-2">
                {items.map((c) => (
                  <li key={c.id}>
                    <Link href={`/assistant/${c.id}`} aria-current={c.id === current ? 'page' : undefined} className={cn('block rounded-md px-2.5 py-2 hover:bg-sunken', c.id === current && 'bg-primary-soft font-semibold')}>
                      <span className="line-clamp-2 break-words">{c.title}</span>
                      <span className={cn('text-sm font-normal', c.id === current ? 'text-ink' : 'text-muted')}>{formatDate(c.updatedAt)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ) : (
            <EmptyState title="None yet.">Only you can read them. They are deleted 90 days after your last question.</EmptyState>
          )
        }
      </QueryView>
    </Panel>
  );
}

function Start({ about, status }: { about?: About; status: Schemas['AiStatusDto'] }) {
  const router = useRouter();
  const live = useAnswers((s) => s[NEW]);
  // Someone who went elsewhere in the meantime is not called back.
  const go = (id: string) => window.location.pathname === '/assistant' && router.replace(`/assistant/${id}`);
  return (
    <Panel title={about ? `About ${aboutName(about)}` : 'New conversation'}>
      {live ? (
        <ol className="grid gap-5 p-5">
          <Answering live={live} />
        </ol>
      ) : null}
      <Composer key={about ? aboutHref(about) : ''} status={status} about={about} starters={live ? [] : STARTERS[about?.kind ?? 'ANY']} live={live} onStart={go} />
    </Panel>
  );
}

function Conversation({ id, status }: { id: string; status: Schemas['AiStatusDto'] }) {
  const router = useRouter();
  const queries = useQueryClient();
  const live = useAnswers((s) => s[id]);
  const conversation = useQuery({ queryKey: conversationKey(id), queryFn: () => api<Schemas['AiConversationDto']>(`/ai/conversations/${id}`) });
  return (
    <QueryView query={conversation} rows={6}>
      {(c) => {
        // The question is already stored while its answer is being written.
        const asked = live && c.messages.at(-1)?.author === 'PERSON' && c.messages.at(-1)?.text === live.question;
        return (
          <Panel
            title={c.title}
            actions={
              <div className="flex gap-1">
                <FormDialog
                  trigger="Rename"
                  variant="ghost"
                  title="Rename this conversation"
                  submit="Save"
                  onSubmit={async (v) => {
                    await api(`/ai/conversations/${id}`, { method: 'PATCH', body: { title: v.title } });
                    await queries.invalidateQueries({ queryKey: ['ai'] });
                  }}
                >
                  <Field label="Name">
                    <Input name="title" defaultValue={c.title} required maxLength={120} />
                  </Field>
                </FormDialog>
                <ConfirmButton
                  trigger="Delete"
                  variant="ghost"
                  title="Delete this conversation?"
                  description="It cannot be brought back. What you made from its suggestions stays."
                  confirm="Delete"
                  onConfirm={async () => {
                    await api(`/ai/conversations/${id}`, { method: 'DELETE' });
                    router.push('/assistant');
                    queries.removeQueries({ queryKey: conversationKey(id) });
                    await queries.invalidateQueries({ queryKey: ['ai', 'conversations'] });
                  }}
                />
              </div>
            }
          >
            <ol aria-label="Messages" className="grid gap-5 p-5">
              {(asked ? c.messages.slice(0, -1) : c.messages).map((m) => (
                <Said key={m.id} message={m} conversationId={id} />
              ))}
              {live ? <Answering live={live} /> : null}
            </ol>
            {status.state === 'READY' ? <Composer status={status} conversationId={id} live={live} /> : null}
          </Panel>
        );
      }}
    </QueryView>
  );
}

const Question = ({ text }: { text: string }) => (
  <li className="ml-auto max-w-[85%] rounded-lg bg-primary-soft px-4 py-2.5">
    <span className="sr-only">You asked: </span>
    <span className="break-words whitespace-pre-wrap">{text}</span>
  </li>
);

function Said({ message: m, conversationId }: { message: Message; conversationId: string }) {
  if (m.author === 'PERSON') return <Question text={m.text} />;
  if (m.author === 'NOTICE')
    return (
      <li>
        <Notice tone="warn">{m.text}</Notice>
      </li>
    );
  return (
    <li className="grid min-w-0 gap-3">
      <span className="sr-only">SpotWork AI answered:</span>
      {m.steps.length ? <p className="text-sm text-muted">{m.steps.join('. ')}</p> : null}
      {m.text ? <AnswerText text={m.text} /> : null}
      {m.proposals.map((p) => (
        <ProposalCard key={p.id} proposal={p} conversationId={conversationId} />
      ))}
    </li>
  );
}

function Answering({ live }: { live: Live }) {
  const end = useRef<HTMLParagraphElement>(null);
  // Follows the answer, unless the reader has scrolled up.
  useEffect(() => {
    const el = end.current;
    if (el && el.getBoundingClientRect().top < window.innerHeight + 200) el.scrollIntoView({ block: 'nearest' });
  }, [live.text, live.steps]);
  return (
    <>
      <Question text={live.question} />
      <li className="grid min-w-0 gap-3">
        {live.text ? <AnswerText text={live.text} /> : null}
        <p ref={end} role="status" className="scroll-mb-40 text-sm text-muted">
          <span aria-hidden className="mr-2 inline-block size-2 animate-pulse rounded-full bg-primary" />
          {live.steps.at(-1) ?? 'Thinking'}
        </p>
      </li>
    </>
  );
}

function Composer({ status, conversationId, about, starters = [], live, onStart }: {
  status: Schemas['AiStatusDto'];
  conversationId?: string;
  about?: About;
  starters?: string[];
  live?: Live;
  onStart?: (id: string) => void;
}) {
  const queries = useQueryClient();
  const box = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState<unknown>(null);
  const none = status.left === 0;

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    const question = text.trim();
    if (!question || live || none) return;
    setText('');
    setError(null);
    try {
      await ask(queries, { conversationId, text: question, about, onStart });
    } catch (e) {
      // Nothing typed is ever lost.
      setText((now) => now || question);
      setError(e);
    }
  };
  return (
    <form onSubmit={(e) => void submit(e)} className="grid gap-3 border-t border-line p-4 first:border-t-0">
      {starters.length ? (
        <ul aria-label="Things to ask" className="flex flex-wrap gap-2">
          {starters.map((s) => (
            <li key={s} className="min-w-0">
              <Button
                size="sm"
                variant="secondary"
                className="h-auto min-h-8 py-1.5 text-left font-medium whitespace-normal"
                onClick={() => {
                  setText(s);
                  box.current?.focus();
                }}
              >
                {s}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <FormError error={error} />
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Textarea
            ref={box}
            aria-label="Ask SpotWork AI"
            placeholder="Ask about your work"
            value={text}
            maxLength={8000}
            rows={3}
            disabled={none}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
              e.preventDefault();
              void submit();
            }}
          />
        </div>
        {live ? (
          <Button variant="secondary" size="icon" aria-label="Stop" onClick={live.stop}>
            <Square />
          </Button>
        ) : (
          <Button type="submit" size="icon" aria-label="Send" disabled={!text.trim() || none}>
            <SendHorizontal />
          </Button>
        )}
      </div>
      <p className="text-sm text-muted">
        {none ? 'You have no questions left today.' : `${plural(status.left, 'question')} left today.`} Your question, and what it looks up for you, is sent to Anthropic to be answered. It can be wrong, so check what matters.
      </p>
    </form>
  );
}
