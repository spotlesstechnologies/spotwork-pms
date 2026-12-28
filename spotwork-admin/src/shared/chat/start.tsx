'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquare, UserPlus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, type Schemas } from '../lib/api';
import { fullName } from '../lib/format';
import { useCan, useMe } from '../lib/session';
import { EmptyState, QueryView } from '../ui/data';
import { Dialog } from '../ui/dialog';
import { Checkbox, Field, FormError, Input, Select, Textarea } from '../ui/form';
import { FormDialog } from '../ui/form-dialog';
import { Button } from '../ui/primitives';
import { toast } from '../ui/toast';
import { PeopleChoice, usePlaces } from '../work/people-choice';
import { type Channel, changeChannel, type Message, useConversations } from './data';

type Person = Schemas['PersonRefDto'];
interface Opened {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Opens a conversation, and makes sure it is in the list. */
function useOpenConversation() {
  const router = useRouter();
  const queries = useQueryClient();
  return async (load: Promise<Channel>) => {
    const channel = await load;
    await queries.invalidateQueries({ queryKey: ['chat', 'list'] });
    router.push(`/chat/${channel.id}`);
  };
}

/** Direct messages with one person. Not shown to someone about themselves. */
export function MessageButton({ userId, name, icon }: { userId: string; /** Where there are several. */ name?: string; icon?: boolean }) {
  const me = useMe();
  const open = useOpenConversation();
  const start = useMutation({ mutationFn: () => open(api<Channel>('/chat/conversations', { method: 'POST', body: { userIds: [userId] } })) });
  if (userId === me.id) return null;
  return (
    <div className="grid justify-items-end gap-2">
      <Button variant={icon ? 'ghost' : name ? 'primary' : 'secondary'} size={icon ? 'icon' : name ? 'sm' : 'md'} busy={start.isPending} onClick={() => start.mutate()}>
        <MessageSquare aria-hidden /> <span className={icon ? 'sr-only' : undefined}>Message{name ? <span className="sr-only"> {name}</span> : null}</span>
      </Button>
      <FormError error={start.error} />
    </div>
  );
}

export function NewConversation({ open, onOpenChange }: Opened) {
  const go = useOpenConversation();
  const [chosen, setChosen] = useState<Person[]>([]);
  return (
    <FormDialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) setChosen([]);
      }}
      title="New message"
      description="Only the people you choose can read it. That does not change later: to include someone else, start a new one."
      submit="Open conversation"
      onSubmit={() => {
        if (!chosen.length) throw new Error('Choose at least one person.');
        return go(api<Channel>('/chat/conversations', { method: 'POST', body: { userIds: chosen.map((p) => p.id) } }));
      }}
    >
      <PeopleChoice chosen={chosen} onChange={setChosen} />
    </FormDialog>
  );
}

/** Administrators make channels. The API decides again. */
export const useMakesChannels = () => useCan()('admin.access');

export function NewChannel({ open, onOpenChange }: Opened) {
  const go = useOpenConversation();
  const oversees = useCan()('channel.manage');
  const places = usePlaces('admin.access');
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="New channel"
      description="A channel is for a topic or a group of colleagues. A project starts its own from its About page."
      submit="Create channel"
      onSubmit={({ name, topic, place = '', reads }, data) => {
        const [organisationId, departmentId] = place.split('|');
        return go(
          api<Channel>('/chat/channels', {
            method: 'POST',
            body: {
              name,
              topic,
              organisationId,
              departmentId: departmentId || null,
              isPrivate: reads === 'PRIVATE',
              ...(oversees ? { wide: data.has('wide'), announceOnly: data.has('announceOnly') } : {}),
            },
          }),
        );
      }}
    >
      <Field label="Name">
        <Input name="name" required minLength={2} maxLength={80} />
      </Field>
      <Field label="What is it about?">
        <Input name="topic" maxLength={250} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="For the people of">
          <Select name="place" required defaultValue={places[0]?.value}>
            {places.map((p) => (
              <option key={p.value} value={p.value}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Who can read it">
          <Select name="reads" defaultValue="PUBLIC">
            <option value="PUBLIC">Everyone there, without joining</option>
            <option value="PRIVATE">Only people who are added</option>
          </Select>
        </Field>
      </div>
      {oversees ? (
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-sm font-medium">For announcements</legend>
          <Checkbox name="announceOnly" label="Only its managers write" hint="Everyone it covers joins by itself and cannot leave" />
          <Checkbox name="wide" label="Include the companies beneath" hint="Not for a department" />
        </fieldset>
      ) : null}
    </FormDialog>
  );
}

export function BrowseChannels({ open, onOpenChange }: Opened) {
  const go = useOpenConversation();
  const [search, setSearch] = useState('');
  const channels = useQuery({
    queryKey: ['chat', 'open', search],
    queryFn: () => api<Schemas['OpenChannelListDto']>('/chat/channels/open', { query: { search } }),
    enabled: open,
    placeholderData: (old) => old,
  });
  const join = useMutation({
    mutationFn: async (id: string) => {
      await go(api<Channel>(`/chat/channels/${id}/join`, { method: 'POST' }));
      onOpenChange(false);
    },
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Channels you can join" description="Public channels where you work.">
      <div className="grid gap-4">
        <Field label="Find a channel">
          <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
        </Field>
        <FormError error={join.error} />
        <QueryView query={channels} rows={3}>
          {({ items }) =>
            items.length ? (
              <ul aria-label="Channels" className="max-h-80 divide-y divide-line overflow-y-auto rounded-md border border-line">
                {items.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{c.name}</p>
                      <p className="text-sm text-muted">{[c.topic, [c.organisationName, c.departmentName].filter(Boolean).join(', ')].filter(Boolean).join('. ')}</p>
                    </div>
                    <Button size="sm" variant="secondary" busy={join.isPending && join.variables === c.id} aria-label={`Join ${c.name}`} onClick={() => join.mutate(c.id)}>
                      Join
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title={search ? 'No channel has that name.' : 'You are in every public channel here.'} />
            )
          }
        </QueryView>
      </div>
    </Dialog>
  );
}

export function ForwardDialog({ message, onClose }: { message: Message; onClose: () => void }) {
  // The same for every attempt, so that trying again cannot send it twice.
  const [clientId] = useState(() => crypto.randomUUID());
  const conversations = useConversations().data?.items.filter((c) => !c.archived) ?? [];
  return (
    <FormDialog
      open
      onOpenChange={(o) => (o ? undefined : onClose())}
      title="Forward message"
      description="A copy is sent with the name of whoever wrote it."
      submit="Forward"
      onSubmit={async ({ channelId = '', body = '' }) => {
        await api(`/chat/channels/${channelId}/messages`, { method: 'POST', body: { clientId, body, forwardId: message.id } });
        toast('Forwarded');
      }}
    >
      <Field label="Send to">
        <Select name="channelId" required defaultValue="">
          <option value="">Choose a conversation</option>
          {conversations.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Add something">
        <Textarea name="body" maxLength={8000} />
      </Field>
    </FormDialog>
  );
}

export function AddPerson({ channel, compact }: { channel: Channel; /** Only the picture on a phone. */ compact?: boolean }) {
  const queries = useQueryClient();
  const [chosen, setChosen] = useState<Person[]>([]);
  return (
    <FormDialog
      trigger={
        <>
          <UserPlus aria-hidden /> <span className={compact ? 'max-sm:sr-only' : undefined}>Add people</span>
        </>
      }
      title={`Add people to ${channel.name}`}
      description={channel.isPrivate ? 'They will be able to read everything written here before.' : undefined}
      submit="Add"
      onOpenChange={() => setChosen([])}
      onSubmit={async () => {
        if (!chosen.length) throw new Error('Choose at least one person.');
        for (const p of chosen) {
          await changeChannel(queries, channel.id, '/members', 'POST', { userId: p.id }).catch((e: unknown) => {
            // Those before are in already; adding them again changes nothing.
            throw new Error(`${fullName(p)} was not added. ${e instanceof Error ? e.message : ''}`.trim());
          });
        }
        toast(chosen.length === 1 ? `${fullName(chosen[0]!)} added` : `${chosen.length} people added`);
      }}
    >
      <PeopleChoice chosen={chosen} onChange={setChosen} exclude={channel.people.map((p) => p.id)} hint="Everyone you choose can read and write here" />
    </FormDialog>
  );
}
