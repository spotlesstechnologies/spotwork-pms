'use client';

import * as Menu from '@radix-ui/react-dropdown-menu';
import { useQueryClient } from '@tanstack/react-query';
import { Bookmark, Copy, Ellipsis, Forward, MessageSquareReply, Pencil, Pin, SmilePlus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { cn } from '@/shared/lib/cn';
import { formatDateTime, fullName, plural } from '@/shared/lib/format';
import { useMe } from '@/shared/lib/session';
import { Attachments } from '@/shared/ui/files';
import { FormError, Textarea } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Avatar, Button } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { nameList, parts, timeOf } from './chat-text';
import { act, type Channel, deleteMessage, editMessage, type Message as MessageDto } from './data';
import { ForwardDialog } from './start';

const EMOJI: [emoji: string, name: string][] = [
  ['👍', 'Thumbs up'],
  ['❤️', 'Heart'],
  ['😂', 'Laughing'],
  ['🎉', 'Celebration'],
  ['🙏', 'Thank you'],
  ['👀', 'Looking'],
  ['✅', 'Done'],
  ['😮', 'Surprised'],
];
const menuItem = 'flex h-9 cursor-pointer items-center gap-3 rounded px-3 outline-none data-highlighted:bg-sunken [&_svg]:size-4';
const tool = 'inline-flex size-8 items-center justify-center rounded text-muted hover:bg-sunken hover:text-ink [&_svg]:size-4';

export const authorOf = (m: MessageDto) => (m.author ? fullName(m.author) : 'A former colleague');

export function Body({ message: m }: { message: Pick<MessageDto, 'body' | 'mentions'> }) {
  return (
    <p className="break-words whitespace-pre-wrap">
      {parts(m.body, m.mentions).map((p, i) =>
        p.kind === 'mention' ? (
          <strong key={i} className="rounded bg-primary-soft px-1 font-semibold text-primary dark:text-ink">
            {p.text}
          </strong>
        ) : p.kind === 'link' ? (
          <a key={i} href={p.text} target="_blank" rel="noopener noreferrer" className="text-primary underline">
            {p.text}
          </a>
        ) : (
          p.text
        ),
      )}
    </p>
  );
}

export function Message({ message: m, channel, compact, inThread, highlighted, footer }: {
  message: MessageDto;
  channel: Channel;
  /** Follows another from the same person, so the name is not shown again. */
  compact?: boolean;
  inThread?: boolean;
  highlighted?: boolean;
  footer?: ReactNode;
}) {
  const queries = useQueryClient();
  const me = useMe();
  const [open, setOpen] = useState<'edit' | 'delete' | 'forward' | null>(null);
  const [error, setError] = useState<unknown>(null);
  const run = (work: Promise<unknown>) => {
    setError(null);
    work.catch(setError);
  };
  const react = (emoji: string, on: boolean) => run(act(queries, channel.id, m.id, 'reactions', { emoji, on }));
  const flag = (what: 'pin' | 'save', on: boolean, done: string) => run(act(queries, channel.id, m.id, what, { on }).then(() => toast(done)));
  const writes = channel.joined && !channel.archived;
  const by = authorOf(m);
  const mine = m.author?.id === me.id;

  return (
    <li id={`message-${m.id}`} tabIndex={-1} className={cn('group relative flex gap-3 px-4 hover:bg-sunken/50 focus-within:bg-sunken/50', compact ? 'py-0.5' : 'pt-2.5 pb-1', highlighted && 'bg-primary-soft hover:bg-primary-soft')}>
      <div className="w-9 shrink-0">{compact || !m.author || mine ? null : <Avatar person={m.author} tinted />}</div>
      <div className={cn('flex min-w-0 flex-1 flex-col items-start', mine && 'items-end')}>
        <p className={cn('text-sm', compact && 'sr-only')}>
          <span className="font-semibold">{by}</span>{' '}
          <time dateTime={m.createdAt} title={formatDateTime(m.createdAt)} className="text-muted">
            {timeOf(m.createdAt)}
          </time>
          {m.pinned ? <span className="ml-2 text-muted">Pinned</span> : null}
        </p>
        {m.deleted ? (
          <p className="text-muted italic">This message was deleted.</p>
        ) : open === 'edit' ? (
          <div className="w-full">
            <Edit message={m} onSave={(body) => editMessage(queries, channel.id, m.id, body)} onClose={() => setOpen(null)} />
          </div>
        ) : (
          <>
            {m.body ? (
              <div className={cn('mt-0.5 max-w-[85%] rounded-xl px-3 py-2', mine ? 'rounded-tr-none bg-primary-soft' : 'rounded-tl-none bg-sunken')}>
                <Body message={m} />
              </div>
            ) : null}
            {m.forwarded ? (
              <blockquote className="mt-1 border-l-2 border-control pl-3">
                <p className="text-sm text-muted">Forwarded from {m.forwarded.authorName}</p>
                <p className="break-words whitespace-pre-wrap">{m.forwarded.body}</p>
              </blockquote>
            ) : null}
            <Attachments files={m.files} />
            {m.editedAt ? <p className="text-sm text-muted">Edited</p> : null}
          </>
        )}
        {m.reactions.length ? (
          <ul aria-label="Reactions" className="mt-1 flex flex-wrap gap-1">
            {m.reactions.map((r) => (
              <li key={r.emoji}>
                <button
                  type="button"
                  disabled={!writes}
                  aria-pressed={r.mine}
                  aria-label={`${r.emoji} ${r.people.length}, from ${nameList(r.people)}`}
                  title={r.people.join(', ')}
                  onClick={() => react(r.emoji, !r.mine)}
                  className={cn('inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-sm', r.mine ? 'border-primary bg-primary-soft' : 'border-line bg-surface')}
                >
                  {r.emoji} {r.people.length}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {m.replyCount && !inThread ? (
          <Link href={`/chat/${channel.id}?thread=${m.id}`} scroll={false} className="mt-1 inline-block text-sm font-medium text-primary underline">
            {plural(m.replyCount, 'reply', 'replies')}
          </Link>
        ) : null}
        <FormError error={error} />
        {footer}
      </div>
      {m.deleted || open === 'edit' ? null : (
        <div className="absolute -top-3 right-3 flex rounded-md border border-line bg-raised shadow-sm not-focus-within:not-has-data-[state=open]:opacity-0 group-hover:opacity-100! pointer-coarse:opacity-100!">
          {writes ? (
            <Menu.Root>
              <Menu.Trigger className={tool} aria-label={`React to ${by}, ${timeOf(m.createdAt)}`}>
                <SmilePlus />
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Content align="end" className="z-50 grid grid-cols-4 gap-1 rounded-lg border border-line bg-raised p-1.5 shadow-xl">
                  {EMOJI.map(([emoji, name]) => (
                    <Menu.Item key={emoji} aria-label={name} textValue={name} onSelect={() => react(emoji, true)} className="flex size-10 cursor-pointer items-center justify-center rounded text-xl outline-none data-highlighted:bg-sunken">
                      {emoji}
                    </Menu.Item>
                  ))}
                </Menu.Content>
              </Menu.Portal>
            </Menu.Root>
          ) : null}
          {inThread || m.threadId ? null : (
            <Link href={`/chat/${channel.id}?thread=${m.id}`} scroll={false} className={tool} aria-label={`Reply to ${by}, ${timeOf(m.createdAt)}`}>
              <MessageSquareReply />
            </Link>
          )}
          <Menu.Root>
            <Menu.Trigger className={tool} aria-label={`More for ${by}, ${timeOf(m.createdAt)}`}>
              <Ellipsis />
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Content align="end" className="z-50 w-56 rounded-lg border border-line bg-raised p-1.5 shadow-xl">
                {m.canEdit && m.body ? (
                  <Menu.Item className={menuItem} onSelect={() => setOpen('edit')}>
                    <Pencil aria-hidden /> Edit
                  </Menu.Item>
                ) : null}
                <Menu.Item className={menuItem} onSelect={() => flag('save', !m.saved, m.saved ? 'Removed from saved messages' : 'Saved')}>
                  <Bookmark aria-hidden /> {m.saved ? 'Remove from saved' : 'Save for later'}
                </Menu.Item>
                {channel.canPost ? (
                  <Menu.Item className={menuItem} onSelect={() => flag('pin', !m.pinned, m.pinned ? 'Unpinned' : 'Pinned for everyone here')}>
                    <Pin aria-hidden /> {m.pinned ? 'Unpin' : 'Pin'}
                  </Menu.Item>
                ) : null}
                {m.body || m.forwarded ? (
                  <Menu.Item className={menuItem} onSelect={() => setOpen('forward')}>
                    <Forward aria-hidden /> {m.files.length ? 'Forward text' : 'Forward'}
                  </Menu.Item>
                ) : null}
                {m.body ? (
                  <Menu.Item className={menuItem} onSelect={() => run(navigator.clipboard.writeText(m.body).then(() => toast('Copied')))}>
                    <Copy aria-hidden /> Copy text
                  </Menu.Item>
                ) : null}
                {m.canDelete ? (
                  <Menu.Item className={cn(menuItem, 'text-bad')} onSelect={() => setOpen('delete')}>
                    <Trash2 aria-hidden /> Delete
                  </Menu.Item>
                ) : null}
              </Menu.Content>
            </Menu.Portal>
          </Menu.Root>
        </div>
      )}
      <FormDialog
        open={open === 'delete'}
        onOpenChange={(o) => setOpen(o ? 'delete' : null)}
        title={m.author?.id === me.id ? 'Delete your message?' : `Delete this message from ${by}?`}
        description="Its text and files are erased for everyone. A note stays in its place."
        submit="Delete message"
        onSubmit={() => deleteMessage(queries, channel.id, m.id)}
      >
        {null}
      </FormDialog>
      {open === 'forward' ? <ForwardDialog message={m} onClose={() => setOpen(null)} /> : null}
    </li>
  );
}

function Edit({ message, onSave, onClose }: { message: MessageDto; onSave: (body: string) => Promise<void>; onClose: () => void }) {
  const [body, setBody] = useState(message.body);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const save = async () => {
    if (!body.trim()) return;
    setBusy(true);
    try {
      await onSave(body.trim());
      onClose();
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-2 py-1">
      <Textarea
        autoFocus
        aria-label="Edit message"
        maxLength={8000}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
          if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
          e.preventDefault();
          void save();
        }}
      />
      <FormError error={error} />
      <div className="flex gap-2">
        <Button size="sm" busy={busy} disabled={!body.trim()} onClick={() => void save()}>
          Save
        </Button>
        <Button size="sm" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
