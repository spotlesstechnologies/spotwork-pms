'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { formatDate, formatDateTime, fullName, plural } from '@/shared/lib/format';
import { useOrganisationFilter, useOrganisations } from '@/shared/shell/app-shell';
import { CopyField } from '@/shared/ui/copy-field';
import { EmptyState, QueryView, Table } from '@/shared/ui/data';
import { ConfirmButton, Dialog } from '@/shared/ui/dialog';
import { Checkbox, Field, Input, Select } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Badge, Button, PageHeader, Panel, type Tone } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';

type Webhook = Schemas['WebhookDto'];
type State = 'Connected' | 'Disconnected' | 'Configuration required' | 'Unavailable';
const TONE: Record<State, Tone> = { Connected: 'good', Disconnected: 'neutral', 'Configuration required': 'warn', Unavailable: 'neutral' };
const EVENTS: Record<Schemas['WebhookEvent'], string> = {
  'task.created': 'A task is created',
  'task.status': 'A task changes status',
  'task.assignees': 'A task is given to someone else',
  'task.dueDate': 'The due date of a task changes',
  'project.update': 'An update is written about a project',
};
/** What SpotWork cannot connect to yet, and what stands in the way. */
const MISSING: [string, string][] = [
  ['Microsoft Entra ID', 'Signing in with a Microsoft account. Needs an app registration in your Microsoft tenant, and is not built yet.'],
  ['Google Drive', 'Choosing files from Drive. Needs an app registration at Google, and is not built yet.'],
  ['OneDrive', 'Choosing files from OneDrive. Needs an app registration at Microsoft, and is not built yet.'],
  ['Figma', 'Designs beside a task. Not built yet: a link in a task or comment works meanwhile.'],
  ['Vercel', 'Deployments beside a task. Not built yet.'],
  ['Accounting', 'Verified revenue and expenses. Needs the choice of an accounting system, and is not built yet.'],
  ['Meeting service', 'Calls of more than two people. Needs a meeting server, and is not built yet.'],
  ['Azure', 'Deployments and resources beside a project. Not built yet.'],
];

/** Connected only once something has really arrived. */
const stateOf = (setUp: number, working: number): State => (working ? 'Connected' : setUp ? 'Configuration required' : 'Disconnected');

export function Integrations() {
  const queries = useQueryClient();
  const webhooks = useQuery({ queryKey: ['webhooks'], queryFn: () => api<Schemas['WebhookListDto']>('/integrations/webhooks') });
  const repositories = useQuery({ queryKey: ['repositories'], queryFn: () => api<Schemas['CodeConnectionListDto']>('/integrations/repositories/all') });
  const keys = useQuery({ queryKey: ['api-keys', 'all'], queryFn: () => api<Schemas['ApiKeyListDto']>('/integrations/keys', { query: { view: 'all' } }) });
  const calendars = useQuery({ queryKey: ['calendar-feeds'], queryFn: () => api<Schemas['CalendarFeedCountDto']>('/integrations/calendar/count') });
  const code = (host: Schemas['CodeHost']) => {
    const items = repositories.data?.items.filter((r) => r.host === host);
    return items && stateOf(items.length, items.filter((r) => r.connectedAt).length);
  };
  const rows: [name: string, about: string, state: State | undefined][] = [
    ['GitHub', 'Commits and pull requests appear on the tasks they name. Set up by each project, under About and people.', code('GITHUB')],
    ['GitLab', 'Commits and merge requests appear on the tasks they name. Set up by each project, under About and people.', code('GITLAB')],
    ['Google Calendar, Outlook and Apple Calendar', 'Each person can follow their own SpotWork calendar there, one way. Set up by each person in their settings.', calendars.data && stateOf(calendars.data.people, calendars.data.used)],
    ['Webhooks', 'SpotWork tells another service when something happens to a task or project. Set up below.', webhooks.data && stateOf(webhooks.data.total, webhooks.data.items.filter((w) => w.enabled && w.lastDeliveredAt).length)],
    ['REST API and your own programs', 'Programs work with SpotWork through a key that belongs to a person. Each person makes keys in their settings.', keys.data && stateOf(keys.data.total, keys.data.items.filter((k) => k.lastUsedAt).length)],
    ...MISSING.map(([name, about]): [string, string, State] => [name, about, 'Unavailable']),
  ];
  const failed = webhooks.isError || repositories.isError || keys.isError || calendars.isError;
  return (
    <>
      <PageHeader title="Integrations" description="What SpotWork exchanges with other services. Something counts as connected only once it has really worked." />
      <div className="grid gap-6">
        <Panel title="Services">
          <Table caption="Services" head={['Service', 'State', 'What it does']}>
            {rows.map(([name, about, state]) => (
              <tr key={name}>
                <th scope="row" className="px-4 py-3 align-middle font-medium">
                  {name}
                </th>
                <td>{state ? <Badge tone={TONE[state]}>{state}</Badge> : <span className="text-muted">{failed ? 'Not known' : 'Checking'}</span>}</td>
                <td className="min-w-64 text-muted">{about}</td>
              </tr>
            ))}
          </Table>
        </Panel>
        <Panel title="Webhooks" actions={<NewWebhook />}>
          <QueryView query={webhooks} rows={2}>
            {({ items }) =>
              items.length ? (
                <ul aria-label="Webhooks" className="divide-y divide-line">
                  {items.map((w) => (
                    <WebhookRow key={w.id} webhook={w} />
                  ))}
                </ul>
              ) : (
                <EmptyState title="There are no webhooks.">Add one to tell another service, such as Teams, Slack or your own system, when work moves.</EmptyState>
              )
            }
          </QueryView>
        </Panel>
        <Panel title="Repositories">
          <QueryView query={repositories} rows={2}>
            {({ items }) =>
              items.length ? (
                <Table caption="Repositories" head={['Repository', 'Project', 'State', 'Last heard from']}>
                  {items.map((r) => (
                    <tr key={r.id}>
                      <td className="font-medium">{r.repository ?? (r.host === 'GITHUB' ? 'GitHub' : 'GitLab')}</td>
                      <td>{r.projectName}</td>
                      <td>{r.connectedAt ? <Badge tone="good">Connected</Badge> : <Badge tone="warn">Configuration required</Badge>}</td>
                      <td>{r.lastAt ? formatDateTime(r.lastAt) : 'Never'}</td>
                    </tr>
                  ))}
                </Table>
              ) : (
                <EmptyState title="No project has connected a repository." />
              )
            }
          </QueryView>
        </Panel>
        <Panel title="Keys for programs">
          <QueryView query={keys} rows={2}>
            {({ items }) =>
              items.length ? (
                <Table caption="Keys for programs" head={['Name', 'Works as', 'May', 'Last used', 'Ends', 'Actions']}>
                  {items.map((k) => (
                    <tr key={k.id}>
                      <td className="font-medium">
                        {k.name} <span className="font-normal text-muted">({k.start})</span>
                      </td>
                      <td>{k.owner ? fullName(k.owner) : 'Someone who left'}</td>
                      <td>{k.readOnly ? 'Read' : 'Read and change'}</td>
                      <td>{k.lastUsedAt ? formatDateTime(k.lastUsedAt) : 'Never'}</td>
                      <td>{formatDate(k.expiresAt)}</td>
                      <td>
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
                      </td>
                    </tr>
                  ))}
                </Table>
              ) : (
                <EmptyState title="Nobody has made a key." />
              )
            }
          </QueryView>
        </Panel>
      </div>
    </>
  );
}

const useRefresh = () => {
  const queries = useQueryClient();
  return () => queries.invalidateQueries({ queryKey: ['webhooks'] });
};

function NewWebhook() {
  const refresh = useRefresh();
  const chosen = useOrganisationFilter();
  const organisations = useOrganisations().data?.filter((o) => !o.archived) ?? [];
  const [picked, setPicked] = useState('');
  const organisationId = picked || chosen || organisations[0]?.id || '';
  const projects = useQuery({ queryKey: ['projects', 'of', organisationId], queryFn: () => api<Schemas['ProjectPageDto']>('/projects', { query: { organisationId, pageSize: 100 } }), enabled: organisationId !== '' });
  return (
    <FormDialog
      trigger={<><Plus aria-hidden /> Add a webhook</>}
      title="Add a webhook"
      description="It carries the names of tasks, projects and people out of SpotWork, so choose an address you trust."
      submit="Add"
      onSubmit={async (v, data) => {
        await api('/integrations/webhooks', { method: 'POST', body: { name: v.name, url: v.url, organisationId, projectId: v.projectId || undefined, events: data.getAll('event') } });
        await refresh();
        toast('Webhook added. Send a test to see whether it arrives.');
      }}
    >
      <WebhookFields />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Company">
          <Select value={organisationId} onChange={(e) => setPicked(e.target.value)}>
            {organisations.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Project">
          <Select key={organisationId} name="projectId">
            <option value="">All of its projects</option>
            {projects.data?.items.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </FormDialog>
  );
}

function WebhookFields({ webhook: w }: { webhook?: Webhook }) {
  return (
    <>
      <Field label="Name">
        <Input name="name" required maxLength={80} defaultValue={w?.name} placeholder="Teams channel of operations" />
      </Field>
      <Field label="Address" hint="It must begin with https:// and be on the public internet.">
        <Input name="url" type="url" required maxLength={1000} defaultValue={w?.url} placeholder="https://" />
      </Field>
      <fieldset>
        <legend className="mb-1 text-sm font-medium">Tell it when</legend>
        {Object.entries(EVENTS).map(([value, name]) => (
          <Checkbox key={value} name="event" value={value} label={name} defaultChecked={w ? w.events.some((e) => e === value) : value === 'task.status'} />
        ))}
      </fieldset>
    </>
  );
}

function WebhookRow({ webhook: w }: { webhook: Webhook }) {
  const refresh = useRefresh();
  const queries = useQueryClient();
  const [open, setOpen] = useState<'secret' | 'deliveries' | null>(null);
  const patch = async (body: object, said: string) => {
    await api(`/integrations/webhooks/${w.id}`, { method: 'PATCH', body });
    await refresh();
    toast(said);
  };
  const state: State = !w.enabled ? 'Disconnected' : w.lastDeliveredAt ? 'Connected' : 'Configuration required';
  return (
    <li className="grid gap-3 px-5 py-4">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 font-medium break-words">
          {w.name} <Badge tone={TONE[state]}>{w.enabled ? state : 'Switched off'}</Badge>
        </p>
        <p className="text-sm break-all text-muted">{w.url}</p>
        <p className="text-sm text-muted">
          {w.projectName ?? `All projects of ${w.organisationName}`}, {plural(w.events.length, 'kind')} of event. {w.lastDeliveredAt ? `Last delivered ${formatDateTime(w.lastDeliveredAt)}.` : 'Nothing delivered yet.'}
          {w.failures ? ` ${plural(w.failures, 'message')} in a row could not be delivered.` : ''}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <FormDialog
          trigger="Edit"
          label={`Edit ${w.name}`}
          title={`Edit ${w.name}`}
          description="A new address also gets a new secret."
          submit="Save changes"
          onSubmit={(v, data) => patch({ name: v.name, url: v.url, events: data.getAll('event') }, 'Changes saved')}
        >
          <WebhookFields webhook={w} />
        </FormDialog>
        <Button size="sm" variant="secondary" aria-label={`Secret of ${w.name}`} onClick={() => setOpen('secret')}>
          Secret
        </Button>
        <Button size="sm" variant="secondary" aria-label={`Messages of ${w.name}`} onClick={() => setOpen('deliveries')}>
          Messages
        </Button>
        <ConfirmButton
          trigger={w.enabled ? 'Switch off' : 'Switch on'}
          label={`Switch ${w.enabled ? 'off' : 'on'} ${w.name}`}
          title={`Switch ${w.enabled ? 'off' : 'on'} ${w.name}?`}
          description={w.enabled ? 'What happens meanwhile is not sent later.' : 'It is told of what happens from now on.'}
          confirm={w.enabled ? 'Switch off' : 'Switch on'}
          tone={w.enabled ? 'danger' : 'primary'}
          onConfirm={() => patch({ enabled: !w.enabled }, `${w.name} is ${w.enabled ? 'off' : 'on'}`)}
        />
        <ConfirmButton
          variant="ghost"
          trigger="Delete"
          label={`Delete ${w.name}`}
          title={`Delete ${w.name}?`}
          description="Nothing more is sent, and its list of messages goes too."
          confirm="Delete"
          onConfirm={async () => {
            await api(`/integrations/webhooks/${w.id}`, { method: 'DELETE' });
            await refresh();
            queries.removeQueries({ queryKey: ['deliveries', w.id] });
            toast(`${w.name} deleted`);
          }}
        />
      </div>
      <Dialog open={open === 'secret'} onOpenChange={() => setOpen(null)} title={`Secret of ${w.name}`} description="The other side uses it to check that a message really comes from SpotWork. Who looks at it is recorded.">
        <Secret webhook={w} />
      </Dialog>
      <Dialog open={open === 'deliveries'} onOpenChange={() => setOpen(null)} title={`Messages of ${w.name}`} description="Those of the last 30 days, newest first.">
        <Deliveries webhook={w} />
      </Dialog>
    </li>
  );
}

function Secret({ webhook: w }: { webhook: Webhook }) {
  const queries = useQueryClient();
  const key = ['webhook-secret', w.id];
  const get = (renew: boolean) => api<Schemas['WebhookSecretDto']>(`/integrations/webhooks/${w.id}/secret`, { method: 'POST', body: { renew } });
  // Each look is recorded, so it looks once, and forgets it when the dialog closes.
  const secret = useQuery({ queryKey: key, queryFn: () => get(false), staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false, refetchOnReconnect: false });
  return (
    <QueryView query={secret} rows={1}>
      {({ secret: value }) => (
        <div className="grid justify-items-start gap-4">
          <div className="w-full">
            <CopyField label="Secret" value={value} />
          </div>
          <p className="text-sm text-muted">Each message has a header X-SpotWork-Signature with t, the time, and v1, the HMAC SHA-256 of the time, a full stop and the body.</p>
          <ConfirmButton trigger="Make a new secret" title="Make a new secret?" description="The other side refuses messages until it has the new one." confirm="Make a new secret" onConfirm={async () => queries.setQueryData(key, await get(true))} />
        </div>
      )}
    </QueryView>
  );
}

const DELIVERY: Record<Schemas['DeliveryState'], [string, Tone]> = { WAITING: ['Waiting', 'warn'], DELIVERED: ['Delivered', 'good'], FAILED: ['Failed', 'bad'] };

function Deliveries({ webhook: w }: { webhook: Webhook }) {
  const queries = useQueryClient();
  const key = ['deliveries', w.id];
  // The first answer comes within seconds, so that is worth waiting for here. Without an error yet, it is still on its way.
  const list = useQuery({ queryKey: key, queryFn: () => api<Schemas['WebhookDeliveryPageDto']>(`/integrations/webhooks/${w.id}/deliveries`, { query: { limit: 50 } }), refetchInterval: (q) => {
    const waiting = q.state.data?.items.filter((d) => d.state === 'WAITING') ?? [];
    return waiting.some((d) => !d.error) ? 2_000 : waiting.length ? 15_000 : false;
  } });
  const [busy, setBusy] = useState(false);
  const send = (path: string) => {
    setBusy(true);
    api(`/integrations/webhooks/${w.id}${path}`, { method: 'POST' })
      .then(() => queries.invalidateQueries({ queryKey: key }))
      .catch((e: unknown) => toast(e instanceof Error ? e.message : 'That did not work.'))
      .finally(() => setBusy(false));
  };
  return (
    <div className="grid gap-4">
      <Button size="sm" variant="secondary" className="justify-self-start" busy={busy} onClick={() => send('/test')}>
        Send a test
      </Button>
      <QueryView query={list} rows={2}>
        {({ items }) =>
          items.length ? (
            <ul aria-label="Messages" className="divide-y divide-line rounded-md border border-line">
              {items.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2">
                      {d.event === 'test' ? 'Test' : (EVENTS[d.event as Schemas['WebhookEvent']] ?? d.event)} <Badge tone={DELIVERY[d.state][1]}>{DELIVERY[d.state][0]}</Badge>
                    </p>
                    <p className="text-sm text-muted">
                      {formatDateTime(d.createdAt)}, {d.tries === 0 ? 'not sent yet' : plural(d.tries, 'try', 'tries')}. {d.error}
                      {d.nextAt && d.error ? ` Next try ${formatDateTime(d.nextAt)}.` : ''}
                    </p>
                  </div>
                  {d.state === 'FAILED' ? (
                    <Button size="sm" variant="secondary" busy={busy} onClick={() => send(`/deliveries/${d.id}/again`)}>
                      Send again
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">Nothing has been sent yet.</p>
          )
        }
      </QueryView>
    </div>
  );
}
