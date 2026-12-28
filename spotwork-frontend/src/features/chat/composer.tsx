'use client';

import { useQueryClient } from '@tanstack/react-query';
import { SendHorizontal } from 'lucide-react';
import { type FormEvent, useEffect, useRef } from 'react';
import { useMe } from '@/shared/lib/session';
import { addFiles, clearUploads, useUploadsOf } from '@/shared/lib/uploads';
import { FileButton, Uploads } from '@/shared/ui/files';
import { Button } from '@/shared/ui/primitives';
import { mentioned } from '@/shared/work/mention';
import { MentionBox } from '@/shared/work/mention-box';
import { type Channel, deliver, discard, send, setDraft, useOutbox } from './data';
import { sayTyping } from './live';
import { RecordButton, Recording, useRecorder } from './recorder';

/** Files for the message being written in a conversation or thread. */
export const takeFiles = (key: string, files: File[], seconds?: number) => void addFiles(`chat:${key}`, files, { most: 10, seconds });

export function Composer({ channel, threadId = null, label }: { channel: Channel; threadId?: string | null; label: string }) {
  const queries = useQueryClient();
  const me = useMe();
  const box = useRef<HTMLTextAreaElement>(null);
  const key = threadId ?? channel.id;
  const body = useOutbox((s) => s.drafts[key] ?? '');
  const { ready, busy } = useUploadsOf(`chat:${key}`);
  const recorder = useRecorder((note, seconds) => {
    takeFiles(key, [note], seconds);
    box.current?.focus();
  });
  const empty = !body.trim() && !ready.length;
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
    if (empty || busy) return;
    setDraft(key, '');
    clearUploads(`chat:${key}`, ready);
    void send(queries, { channelId: channel.id, threadId, body: text, files: ready, mentionIds: mentioned(text, others).map((p) => p.id) });
    box.current?.focus();
  };
  return (
    <form
      onSubmit={submit}
      onPaste={(e) => {
        const files = [...e.clipboardData.files];
        if (!files.length) return;
        e.preventDefault();
        takeFiles(key, files);
      }}
      className="grid gap-2 border-t border-line p-3"
    >
      <Uploads name={`chat:${key}`} className="max-h-48 overflow-y-auto" />
      <Recording recorder={recorder} />
      <div className="flex items-end gap-1">
        <FileButton compact label="Add files" onFiles={(files) => takeFiles(key, files)} />
        <RecordButton recorder={recorder} disabled={recorder.seconds !== null} />
        <div className="min-w-0 flex-1">
          <MentionBox
            ref={box}
            above
            required={false}
            people={others}
            value={body}
            aria-label={label}
            placeholder={label}
            maxLength={8000}
            rows={1}
            className="block min-h-10 resize-none"
            onEnter={submit}
            onChange={(text) => {
              setDraft(key, text);
              if (text.trim()) sayTyping(channel.id);
            }}
          />
        </div>
        <Button type="submit" size="icon" className="ml-1" aria-label="Send" disabled={empty || busy}>
          <SendHorizontal />
        </Button>
      </div>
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
        {o.body ? <p className="break-words whitespace-pre-wrap text-muted">{o.body}</p> : null}
        {o.files.length ? <p className="break-words text-muted">{o.files.map((f) => f.name).join(', ')}</p> : null}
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
