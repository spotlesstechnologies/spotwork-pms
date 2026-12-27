'use client';

import { useQueryClient } from '@tanstack/react-query';
import { SendHorizontal } from 'lucide-react';
import { type FormEvent, useEffect, useRef } from 'react';
import { useMe } from '@/shared/lib/session';
import { Button } from '@/shared/ui/primitives';
import { mentioned } from '../mention';
import { MentionBox } from '../mention-box';
import { type Channel, deliver, discard, send, setDraft, useOutbox } from './data';
import { sayTyping } from './live';

export function Composer({ channel, threadId = null, label }: { channel: Channel; threadId?: string | null; label: string }) {
  const queries = useQueryClient();
  const me = useMe();
  const box = useRef<HTMLTextAreaElement>(null);
  const key = threadId ?? channel.id;
  const body = useOutbox((s) => s.drafts[key] ?? '');
  const others = channel.people.filter((p) => p.id !== me.id);

  // Grows with what is written, up to a point.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight + 2, 200)}px`;
  }, [body]);

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    const text = body.trim();
    if (!text) return;
    setDraft(key, '');
    void send(queries, { channelId: channel.id, threadId, body: text, mentionIds: mentioned(text, others).map((p) => p.id) });
    box.current?.focus();
  };
  return (
    <form onSubmit={submit} className="flex items-end gap-2 border-t border-line p-3">
      <div className="min-w-0 flex-1">
        <MentionBox
          ref={box}
          above
          people={others}
          value={body}
          aria-label={label}
          placeholder={label}
          maxLength={8000}
          rows={1}
          className="min-h-10 resize-none"
          onEnter={submit}
          onChange={(text) => {
            setDraft(key, text);
            if (text.trim()) sayTyping(channel.id);
          }}
        />
      </div>
      <Button type="submit" size="icon" aria-label="Send" disabled={!body.trim()}>
        <SendHorizontal />
      </Button>
    </form>
  );
}

/** Messages on their way, and those that did not get there. */
export function Unsent({ channelId, threadId = null }: { channelId: string; threadId?: string | null }) {
  const queries = useQueryClient();
  const items = useOutbox((s) => s.items);
  return items
    .filter((o) => o.channelId === channelId && o.threadId === threadId)
    .map((o) => (
      <li key={o.clientId} className="px-4 py-1.5 pl-16">
        <p className="break-words whitespace-pre-wrap text-muted">{o.body}</p>
        {o.error ? (
          <div role="alert" className="mt-1 flex flex-wrap items-center gap-2 text-sm">
            <span className="text-bad">Not sent. {o.unreachable ? 'SpotWork will try again when the connection is back.' : o.error}</span>
            <Button size="sm" variant="secondary" onClick={() => void deliver(queries, o)}>
              Try again
            </Button>
            <Button size="sm" variant="ghost" onClick={() => discard(o.clientId)}>
              Discard
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted">Sending</p>
        )}
      </li>
    ));
}
