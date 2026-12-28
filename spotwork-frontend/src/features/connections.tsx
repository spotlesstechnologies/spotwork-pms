'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, apiOrigin, type Schemas } from '@/shared/lib/api';
import { formatDate, formatDateTime } from '@/shared/lib/format';
import { CopyField } from '@/shared/ui/copy-field';
import { EmptyState, QueryView } from '@/shared/ui/data';
import { ConfirmButton, Dialog } from '@/shared/ui/dialog';
import { Field, Input, Select } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Badge, Notice, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';

/** The calendar of the person, for reading in Google Calendar, Outlook or Apple Calendar. */
export function CalendarAddress() {
  const queries = useQueryClient();
  const feed = useQuery({ queryKey: ['calendar-feed'], queryFn: () => api<Schemas['CalendarFeedDto']>('/integrations/calendar') });
  const [address, setAddress] = useState('');
  const make = async () => {
    const made = await api<Schemas['NewCalendarFeedDto']>('/integrations/calendar', { method: 'POST' });
    setAddress(apiOrigin() + made.address);
    await queries.invalidateQueries({ queryKey: ['calendar-feed'] });
  };
  return (
    <Panel title="Your calendar in other apps">
      <QueryView query={feed} rows={1}>
        {({ createdAt, lastUsedAt }) => (
          <div className="grid justify-items-start gap-4 p-5">
            <p className="text-muted">Google Calendar, Outlook and Apple Calendar can show your SpotWork events and shifts. It goes one way: what you change there does not come back, and they may take some hours to notice a change.</p>
            {createdAt ? <p>{lastUsedAt ? `Last read ${formatDateTime(lastUsedAt)}.` : 'No calendar has read it yet.'}</p> : null}
            <div className="flex flex-wrap gap-2">
              {createdAt ? (
                <>
                  <ConfirmButton trigger="Make a new address" title="Make a new address?" description="The address you have now stops working, and calendars that use it stop being updated." confirm="Make a new address" onConfirm={make} />
                  <ConfirmButton
                    trigger="Stop sharing"
                    title="Stop sharing your calendar?"
                    description="The address stops working at once."
                    confirm="Stop sharing"
                    onConfirm={async () => {
                      await api('/integrations/calendar', { method: 'DELETE' });
                      await queries.invalidateQueries({ queryKey: ['calendar-feed'] });
                      toast('Your calendar is no longer shared');
                    }}
                  />
                </>
              ) : (
                <ConfirmButton trigger="Get an address" tone="primary" title="Get an address for your calendar?" description="Anyone who has the address can read the names, times and places of your events, without signing in. Give it only to your own calendar." confirm="Get the address" onConfirm={make} />
              )}
            </div>
          </div>
        )}
      </QueryView>
      <Dialog open={address !== ''} onOpenChange={() => setAddress('')} title="The address of your calendar" description="It is shown this once. In Google Calendar choose Other calendars, then From URL. In Outlook choose Add calendar, then Subscribe from web.">
        <CopyField label="Address" value={address} />
      </Dialog>
    </Panel>
  );
}

/** Keys with which a program works as this person. */
export function Keys() {
  const queries = useQueryClient();
  const keys = useQuery({ queryKey: ['api-keys'], queryFn: () => api<Schemas['ApiKeyListDto']>('/integrations/keys') });
  const [made, setMade] = useState('');
  return (
    <Panel
      title="Keys for programs"
      actions={
        <FormDialog
          trigger="Make a key"
          title="Make a key"
          description="A program with this key can do what you can do in projects, tasks, knowledge and the calendar. It never reaches chat, notes, leave or requests."
          submit="Make the key"
          onSubmit={async (v) => {
            const key = await api<Schemas['NewApiKeyDto']>('/integrations/keys', { method: 'POST', body: { name: v.name, readOnly: v.access === 'read', days: Number(v.days) } });
            await queries.invalidateQueries({ queryKey: ['api-keys'] });
            setMade(key.key);
          }}
        >
          <Field label="What is it for?">
            <Input name="name" required maxLength={80} placeholder="Weekly export" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="It may">
              <Select name="access" defaultValue="read">
                <option value="read">Only read</option>
                <option value="write">Read and change</option>
              </Select>
            </Field>
            <Field label="It works for">
              <Select name="days" defaultValue="90">
                <option value="30">30 days</option>
                <option value="90">90 days</option>
                <option value="365">A year</option>
              </Select>
            </Field>
          </div>
        </FormDialog>
      }
    >
      <QueryView query={keys} rows={1}>
        {({ items }) =>
          items.length ? (
            <ul aria-label="Your keys" className="divide-y divide-line">
              {items.map((k) => (
                <li key={k.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-medium break-words">
                      {k.name} <Badge>{k.readOnly ? 'Only reads' : 'Reads and changes'}</Badge>
                    </p>
                    <p className="text-sm text-muted">
                      Begins with {k.start}, ends {formatDate(k.expiresAt)}, {k.lastUsedAt ? `last used ${formatDateTime(k.lastUsedAt)}` : 'never used'}
                    </p>
                  </div>
                  <ConfirmButton
                    trigger="End"
                    label={`End ${k.name}`}
                    title={`End ${k.name}?`}
                    description="Programs that use it stop working at once. This cannot be undone."
                    confirm="End the key"
                    onConfirm={async () => {
                      await api(`/integrations/keys/${k.id}`, { method: 'DELETE' });
                      await queries.invalidateQueries({ queryKey: ['api-keys'] });
                      toast('Key ended');
                    }}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="You have no keys.">Make one only when a program or script needs to work with SpotWork for you.</EmptyState>
          )
        }
      </QueryView>
      <Dialog open={made !== ''} onOpenChange={() => setMade('')} title="Your new key" description="It is shown this once. Keep it as you would a password.">
        <div className="grid gap-4">
          <CopyField label="Key" value={made} />
          <Notice>Send it with each request in the header Authorization: Bearer, followed by the key. The address is {apiOrigin()}/api/v1.</Notice>
        </div>
      </Dialog>
    </Panel>
  );
}
