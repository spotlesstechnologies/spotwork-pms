'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, apiOrigin, type Schemas } from '@/shared/lib/api';
import { formatDateTime } from '@/shared/lib/format';
import { CopyField } from '@/shared/ui/copy-field';
import { EmptyState, QueryView } from '@/shared/ui/data';
import { ConfirmButton, Dialog } from '@/shared/ui/dialog';
import { Field, Select } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Badge, Button, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';

type Repository = Schemas['CodeConnectionDto'];
const HOSTS: Record<Schemas['CodeHost'], string> = { GITHUB: 'GitHub', GITLAB: 'GitLab' };
const STEPS: Record<Schemas['CodeHost'], string[]> = {
  GITHUB: ['On GitHub, open the repository, then Settings, Webhooks, Add webhook.', 'Enter the address and the secret below.', 'As content type choose application/json.', 'Choose individual events: pushes and pull requests.'],
  GITLAB: ['On GitLab, open the project, then Settings, Webhooks, Add new webhook.', 'Enter the address below, and the secret as secret token.', 'Choose push events and merge request events.', 'After saving, use Test to send the first message.'],
};

/** Repositories tell SpotWork of commits. SpotWork cannot read or change any code. */
export function RepositoriesPanel({ project: p }: { project: Schemas['ProjectDto'] }) {
  const queries = useQueryClient();
  const key = ['repositories', p.id];
  const list = useQuery({ queryKey: key, queryFn: () => api<Schemas['CodeConnectionListDto']>('/integrations/repositories', { query: { projectId: p.id } }) });
  const [setup, setSetup] = useState<{ repository: Repository; secret: string } | null>(null);
  const manage = p.canManage && !p.archived;
  const show = async (repository: Repository, renew = false) => {
    const { secret } = await api<Schemas['CodeSecretDto']>(`/integrations/repositories/${repository.id}/secret`, { method: 'POST', body: { renew } });
    setSetup({ repository, secret });
  };
  return (
    <Panel
      title="Repositories"
      actions={
        manage ? (
          <FormDialog
            trigger="Connect a repository"
            title="Connect a repository"
            description="Commits and pull requests that name a task then appear on that task. SpotWork is only told about them: it cannot read or change the code."
            submit="Continue"
            onSubmit={async (v) => {
              const made = await api<Repository>('/integrations/repositories', { method: 'POST', body: { projectId: p.id, host: v.host } });
              await queries.invalidateQueries({ queryKey: key });
              await show(made);
            }}
          >
            <Field label="Where is it?">
              <Select name="host">
                {Object.entries(HOSTS).map(([value, name]) => (
                  <option key={value} value={value}>
                    {name}
                  </option>
                ))}
              </Select>
            </Field>
          </FormDialog>
        ) : null
      }
    >
      <QueryView query={list} rows={1}>
        {({ items }) =>
          items.length ? (
            <ul aria-label="Repositories" className="divide-y divide-line">
              {items.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-medium break-words">
                      {r.repository ?? HOSTS[r.host]} {r.connectedAt ? <Badge tone="good">Connected</Badge> : <Badge tone="warn">Configuration required</Badge>}
                    </p>
                    <p className="text-sm text-muted">{r.lastAt ? `${HOSTS[r.host]}, last heard from ${formatDateTime(r.lastAt)}` : `${HOSTS[r.host]} has not sent anything yet.`}</p>
                  </div>
                  {manage ? (
                    <div className="flex flex-wrap gap-2">
                      <SetUp repository={r} show={show} />
                      <ConfirmButton
                        variant="ghost"
                        trigger="Disconnect"
                        label={`Disconnect ${r.repository ?? HOSTS[r.host]}`}
                        title={`Disconnect ${r.repository ?? HOSTS[r.host]}?`}
                        description="Its commits and pull requests disappear from the tasks here. Nothing changes in the repository."
                        confirm="Disconnect"
                        onConfirm={async () => {
                          await api(`/integrations/repositories/${r.id}`, { method: 'DELETE' });
                          await Promise.all([queries.invalidateQueries({ queryKey: key }), queries.invalidateQueries({ queryKey: ['task-code'] })]);
                          toast('Repository disconnected');
                        }}
                      />
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No repository is connected.">Once one is, a commit that names a task, such as {p.key}-1, appears on that task.</EmptyState>
          )
        }
      </QueryView>
      <Dialog open={setup !== null} onOpenChange={() => setSetup(null)} title={`Set up ${setup ? HOSTS[setup.repository.host] : ''}`}>
        {setup ? (
          <div className="grid gap-4">
            <ol className="grid list-decimal gap-1.5 pl-5">
              {STEPS[setup.repository.host].map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
            <CopyField label="Address" value={apiOrigin() + setup.repository.address} />
            <CopyField label="Secret" value={setup.secret} />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-sm text-sm text-muted">It counts as connected once the first message arrives. Who looks at the secret is recorded.</p>
              <ConfirmButton trigger="Make a new secret" title="Make a new secret?" description="The secret you have now stops working, so enter the new one there too." confirm="Make a new secret" onConfirm={() => show(setup.repository, true)} />
            </div>
          </div>
        ) : null}
      </Dialog>
    </Panel>
  );
}

function SetUp({ repository: r, show }: { repository: Repository; show: (r: Repository) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="sm"
      variant="secondary"
      busy={busy}
      aria-label={`Set up ${r.repository ?? HOSTS[r.host]}`}
      onClick={() => {
        setBusy(true);
        show(r).catch((e: unknown) => toast(e instanceof Error ? e.message : 'That did not work.')).finally(() => setBusy(false));
      }}
    >
      Set up
    </Button>
  );
}
