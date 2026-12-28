'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { useMe } from '@/shared/lib/session';
import { QueryView, Table } from '@/shared/ui/data';
import { FormError } from '@/shared/ui/form';
import { Button, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { pushIsOn, pushSupported, turnPushOff, turnPushOn } from '@/shared/work/push';

type Choices = Schemas['NotificationChoicesDto'];
type Choice = Schemas['NotificationChoiceDto'];

const TOPICS: Record<Choice['topic'], [name: string, about: string]> = {
  TASKS: ['Tasks and projects', 'Work given to you, and comments and moves on tasks you follow'],
  MENTIONS: ['Mentions', 'Someone names you in a comment or a message'],
  MESSAGES: ['Messages', 'Direct and group messages, and replies to you'],
  CALLS: ['Missed calls', 'Someone called and you did not answer'],
  EVENTS: ['Calendar', 'Invitations, answers, changes, and events about to start'],
  DEADLINES: ['Deadlines', 'Tasks due tomorrow, or overdue'],
  REPORTS: ['Daily reports', 'Reports due, sent, missing or reviewed'],
  APPROVALS: ['Approvals', 'Requests waiting for you, and answers to your own'],
  KNOWLEDGE: ['Pages, notes and whiteboards', 'Pages to check, comments, reminders, and what colleagues share with you'],
  GOALS: ['Goals and reviews', 'Goals set for you, reviews and feedback'],
  FORMS: ['Forms', 'Surveys and polls to answer, and incidents reported to you'],
  ANNOUNCEMENTS: ['Announcements', 'Posts in announcement channels'],
  SECURITY: ['Your account', 'New devices, password and role changes. Always sent by email'],
};
const WAYS = [['inApp', 'In SpotWork'], ['email', 'Email'], ['push', 'Browser']] as const;
const KEY = ['notifications', 'choices'];

export function NotificationSettings() {
  const queries = useQueryClient();
  const choices = useQuery({ queryKey: KEY, queryFn: () => api<Choices>('/notifications/choices') });
  const save = useMutation({
    // One after another, so that quick changes to one row cannot overtake each other.
    scope: { id: 'notification-choices' },
    mutationFn: ({ topic, inApp, email, push }: Choice) => api<Choices>('/notifications/choices', { method: 'PATCH', body: { topic, inApp, email, push } }),
    onMutate: (next) => queries.setQueryData<Choices>(KEY, (old) => old && { ...old, items: old.items.map((c) => (c.topic === next.topic ? next : c)) }),
    onError: () => queries.invalidateQueries({ queryKey: KEY }),
  });
  return (
    <div id="notifications" className="min-w-0 scroll-mt-20">
      <Panel title="Notifications">
        <FormError error={save.error} />
        <QueryView query={choices} rows={7}>
          {({ items, pushKey }) => (
            <>
              <Table caption="What to tell you about, and how" head={['Tell me about', ...WAYS.map(([, name]) => name)]}>
                {items.map((c) => (
                  <tr key={c.topic}>
                    <th scope="row" className="min-w-52 px-5 py-3 font-medium">
                      {TOPICS[c.topic][0]}
                      <span className="block text-sm font-normal text-muted">{TOPICS[c.topic][1]}</span>
                    </th>
                    {WAYS.map(([way, name]) => (
                      <td key={way}>
                        {c.locked.includes(way) && !c[way] ? (
                          <span className="text-sm text-muted">In Chat</span>
                        ) : (
                          <input
                            type="checkbox"
                            className="size-5 accent-primary"
                            aria-label={`${TOPICS[c.topic][0]}: ${name}`}
                            checked={c[way]}
                            disabled={c.locked.includes(way)}
                            onChange={(e) => save.mutate({ ...c, [way]: e.target.checked })}
                          />
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </Table>
              <p className="border-t border-line px-5 py-3 text-sm text-muted">
                Emails wait ten minutes, an hour for messages, and leave out whatever you have read meanwhile. Do not disturb, in Chat, holds back browser notifications.
              </p>
              <ThisBrowser pushKey={pushKey} />
            </>
          )}
        </QueryView>
      </Panel>
    </div>
  );
}

const never = () => () => {};

function ThisBrowser({ pushKey }: { pushKey: string | null }) {
  const me = useMe();
  const queries = useQueryClient();
  // The server rendering the page cannot know.
  const supported = useSyncExternalStore(never, pushSupported, () => null);
  const on = useQuery({ queryKey: ['notifications', 'this-browser', me.id], queryFn: () => pushIsOn(me.id), enabled: Boolean(supported) });
  const change = useMutation({
    mutationFn: async () => {
      if (on.data) await turnPushOff();
      else if (await turnPushOn(pushKey!, me.id)) toast('This browser now shows your notifications.');
    },
    onSettled: () => queries.invalidateQueries({ queryKey: ['notifications', 'this-browser'] }),
  });
  const blocked = supported && !on.data && Notification.permission === 'denied';
  return (
    <div className="grid justify-items-start gap-3 border-t border-line p-5">
      <h3 className="font-medium">This browser</h3>
      {!pushKey ? (
        <p className="text-muted">Browser notifications are not set up on this installation of SpotWork.</p>
      ) : supported === false ? (
        <p className="text-muted">This browser cannot show notifications. On an iPhone or iPad, add SpotWork to the Home Screen first.</p>
      ) : blocked ? (
        <p className="text-muted">You blocked notifications from SpotWork. Allow them in the browser&apos;s settings for this site, then reload the page.</p>
      ) : (
        <>
          <p className="text-muted">
            {on.data ? 'Shows your notifications even when SpotWork is closed, until you sign out.' : 'Turn this on to be told even when SpotWork is closed. Your browser will ask you to allow it.'}
          </p>
          {change.isError ? <FormError error={new Error('The browser could not turn on notifications. Check your connection and try again.')} /> : null}
          <Button variant="secondary" disabled={on.data === undefined} busy={change.isPending} onClick={() => change.mutate()}>
            {on.data ? 'Turn off in this browser' : 'Turn on in this browser'}
          </Button>
        </>
      )}
    </div>
  );
}
