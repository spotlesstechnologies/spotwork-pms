'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { formatDateTime, fullName, plural } from '@/shared/lib/format';
import { useMe } from '@/shared/lib/session';
import { EmptyState, QueryView } from '@/shared/ui/data';
import { ConfirmButton, Dialog } from '@/shared/ui/dialog';
import { Field, Input } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Avatar, Badge, Button } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import Link from 'next/link';
import { type Channel, changeChannel, usePinned } from './data';
import { authorOf, Body } from './message';
import { AddPerson } from './start';

export function Details({ channel: c, open, onOpenChange }: { channel: Channel; open: boolean; onOpenChange: (open: boolean) => void }) {
  const queries = useQueryClient();
  const router = useRouter();
  const me = useMe();
  const change = async (path: string, method: 'POST' | 'PATCH' | 'DELETE', body: object | undefined, done: string) => {
    await changeChannel(queries, c.id, path, method, body);
    toast(done);
  };
  const isChannel = c.kind === 'CHANNEL';
  const canAdd = isChannel && !c.projectId && !c.archived && (c.canManage || (c.joined && !c.isPrivate));
  const place = c.projectName ? `The project ${c.projectName}` : [c.organisationName, c.departmentName].filter(Boolean).join(', ');
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={isChannel ? `About ${c.name}` : 'People here'}>
      <div className="grid gap-5">
        {isChannel ? (
          <div className="grid gap-1">
            {c.topic ? <p className="break-words">{c.topic}</p> : null}
            <p className="text-sm text-muted">
              {place}
              {c.wide ? ' and the companies beneath' : ''}. {c.isPrivate ? 'Only its people can read it.' : 'Everyone there can read it.'}
              {c.announceOnly ? ' Only its managers write.' : ''}
              {c.projectId ? ' People join and leave with the project.' : ''}
            </p>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {canAdd ? <AddPerson channel={c} /> : null}
          {c.canManage ? (
            <FormDialog
              trigger="Edit"
              title={`Edit ${c.name}`}
              submit="Save changes"
              onSubmit={(v) => change('', 'PATCH', v, 'Channel saved')}
            >
              <Field label="Name">
                <Input name="name" required minLength={2} maxLength={80} defaultValue={c.name} />
              </Field>
              <Field label="What is it about?">
                <Input name="topic" maxLength={250} defaultValue={c.topic} />
              </Field>
            </FormDialog>
          ) : null}
          {c.joined ? (
            <Button size="sm" variant="secondary" onClick={() => void change('/mine', 'PATCH', { muted: !c.muted }, c.muted ? 'Unmuted' : 'Muted')}>
              {c.muted ? 'Unmute' : 'Mute'}
            </Button>
          ) : null}
          {isChannel && c.joined && !c.projectId && !c.announceOnly ? (
            <ConfirmButton
              trigger="Leave"
              title={`Leave ${c.name}?`}
              description={c.isPrivate ? 'You will no longer be able to read it. Someone in it would have to add you again.' : 'You can join again whenever you like.'}
              confirm="Leave channel"
              onConfirm={async () => {
                await changeChannel(queries, c.id, `/members/${me.id}`, 'DELETE');
                router.push('/chat');
              }}
            />
          ) : null}
          {c.canManage ? (
            <ConfirmButton
              trigger={c.archived ? 'Restore' : 'Archive'}
              tone={c.archived ? 'primary' : 'danger'}
              title={c.archived ? `Restore ${c.name}?` : `Archive ${c.name}?`}
              description={c.archived ? 'People can write in it again.' : 'Its people can still read it, but nobody can write. You can restore it later.'}
              confirm={c.archived ? 'Restore channel' : 'Archive channel'}
              onConfirm={() => change('', 'PATCH', { archived: !c.archived }, c.archived ? 'Channel restored' : 'Channel archived')}
            />
          ) : null}
        </div>
        <section>
          <h3 className="font-semibold">{plural(c.peopleCount, 'person', 'people')}</h3>
          {c.people.length < c.peopleCount ? <p className="text-sm text-muted">Its managers and the people you work with are shown.</p> : null}
          <ul className="mt-2 divide-y divide-line">
            {c.people.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-2.5">
                <Avatar person={p} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{fullName(p)}</p>
                  <p className="text-sm text-muted">
                    {p.jobTitle}
                    {p.quietUntil ? `. Do not disturb until ${formatDateTime(p.quietUntil)}` : p.online ? '. Online' : ''}
                  </p>
                </div>
                {isChannel && p.role === 'MANAGER' ? <Badge>Manager</Badge> : null}
                {isChannel && c.canManage && !c.projectId && p.id !== me.id ? (
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={p.role === 'MANAGER' ? `Make member: ${fullName(p)}` : `Make manager: ${fullName(p)}`}
                      onClick={() => void change('/members', 'POST', { userId: p.id, role: p.role === 'MANAGER' ? 'MEMBER' : 'MANAGER' }, 'Role changed').catch(() => toast('That could not be changed.'))}
                    >
                      {p.role === 'MANAGER' ? 'Make member' : 'Make manager'}
                    </Button>
                    {c.announceOnly ? null : (
                      <ConfirmButton
                        variant="ghost"
                        trigger="Remove"
                        label={`Remove ${fullName(p)}`}
                        title={`Remove ${fullName(p)}?`}
                        description="They stop receiving messages at once."
                        confirm="Remove"
                        onConfirm={() => change(`/members/${p.id}`, 'DELETE', undefined, 'Removed')}
                      />
                    )}
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Dialog>
  );
}

export function PinnedMessages({ channel, open, onOpenChange }: { channel: Channel; open: boolean; onOpenChange: (open: boolean) => void }) {
  const pinned = usePinned(channel.id, open);
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Pinned messages">
      <QueryView query={pinned} rows={2}>
        {({ items }) =>
          items.length ? (
            <ul className="divide-y divide-line">
              {items.map((m) => (
                <li key={m.id} className="py-3">
                  <p className="text-sm">
                    <span className="font-semibold">{authorOf(m)}</span> <span className="text-muted">{formatDateTime(m.createdAt)}</span>
                  </p>
                  <Body message={m.body ? m : { ...m, body: m.forwarded?.body ?? '' }} />
                  <Link href={`/chat/${channel.id}?message=${m.id}`} onClick={() => onOpenChange(false)} className="text-sm font-medium text-primary underline">
                    Show in conversation
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Nothing is pinned here.">Pin a message to keep it easy to find for everyone.</EmptyState>
          )
        }
      </QueryView>
    </Dialog>
  );
}
