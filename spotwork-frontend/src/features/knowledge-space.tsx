'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { type FormEvent, useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { fullName } from '@/shared/lib/format';
import { useCan } from '@/shared/lib/session';
import { EmptyState, QueryView } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Checkbox, Field, FormError, Input, Textarea } from '@/shared/ui/form';
import { Badge, Button, Notice, PageHeader, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { NewPage, PageTree, PlaceNote, useRefreshKnowledge, useSpace } from './knowledge';

type Space = Schemas['WikiSpaceDetailDto'];

export function KnowledgeSpace({ id }: { id: string }) {
  const space = useSpace(id);
  return (
    <>
      <Link href="/knowledge" className="mb-4 inline-block text-sm font-medium text-primary underline">
        Knowledge base
      </Link>
      <QueryView query={space}>{(s) => <SpaceView space={s} />}</QueryView>
    </>
  );
}

function SpaceView({ space: s }: { space: Space }) {
  return (
    <>
      <PageHeader title={s.name} description={<><span className="block">{s.about}</span><span className="text-sm"><PlaceNote space={s} /></span></>} actions={s.canWrite ? <NewPage space={s} /> : null} />
      {s.archived ? (
        <div className="mb-5">
          <Notice>This space is archived. It can be read but not changed.</Notice>
        </div>
      ) : null}
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-5">
          <Panel title="Pages">
            {s.tree.length ? (
              <div className="p-3">
                <PageTree tree={s.tree} label="Pages" />
              </div>
            ) : (
              <EmptyState title="No pages yet." />
            )}
          </Panel>
          {s.bin.length ? <Bin space={s} /> : null}
        </div>
        <div className="grid min-w-0 gap-5">
          {s.canManage ? (
            <SpaceSettings key={s.id} space={s} />
          ) : s.writers.length ? (
            <Panel title="Writers">
              <ul className="grid gap-1.5 p-5">
                {s.writers.map((w) => (
                  <li key={w.id}>{fullName(w)}</li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>
      </div>
    </>
  );
}

function Bin({ space: s }: { space: Space }) {
  const refresh = useRefreshKnowledge();
  return (
    <Panel title="Put aside" note="Seen only by writers">
      <ul aria-label="Put aside" className="divide-y divide-line">
        {s.bin.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
            <Link href={`/knowledge/${p.id}?draft=true`} className="min-w-0 font-medium break-words hover:underline">
              {p.title}
            </Link>
            {s.canWrite ? (
              <ConfirmButton
                trigger="Bring back"
                label={`Bring back ${p.title}`}
                title={`Bring back ${p.title}?`}
                description={p.published ? 'Readers can open it again.' : 'It becomes a draft again.'}
                confirm="Bring back"
                tone="primary"
                onConfirm={async () => {
                  await api(`/knowledge/pages/${p.id}/restore`, { method: 'POST' });
                  await refresh();
                  toast('Page brought back');
                }}
              />
            ) : null}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function SpaceSettings({ space: s }: { space: Space }) {
  const refresh = useRefreshKnowledge();
  const can = useCan()('employee.read');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  // In a project its members write already, so only they can be asked.
  const project = useQuery({ queryKey: ['project', s.projectId], queryFn: () => api<Schemas['ProjectDto']>(`/projects/${s.projectId}`), enabled: Boolean(s.projectId) });
  const people = useQuery({ queryKey: ['employees', 'picker', { organisationId: undefined }], queryFn: () => api<Schemas['EmployeePageDto']>('/employees', { query: { pageSize: 100 } }), enabled: can && !s.projectId });
  const others = s.projectId ? (project.data?.members ?? []).filter((m) => m.role === 'VIEWER') : (people.data?.items ?? []);
  const known = [...new Map([...s.writers, ...others].map((p) => [p.id, p])).values()];
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await api(`/knowledge/spaces/${s.id}`, { method: 'PATCH', body: { name: data.get('name'), about: data.get('about'), reviewed: data.has('reviewed'), writerIds: data.getAll('writerIds') } });
      await refresh();
      toast('Space saved');
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel title="Settings" actions={s.archived ? <Badge>Archived</Badge> : null}>
      <form className="grid gap-4 p-5" onSubmit={(e) => void save(e)}>
        <Field label="Name">
          <Input name="name" required minLength={2} maxLength={120} defaultValue={s.name} />
        </Field>
        <Field label="What it is about">
          <Textarea name="about" rows={3} maxLength={500} defaultValue={s.about} />
        </Field>
        <Checkbox name="reviewed" label="Check pages before they are published" hint="Writers send a page in. Only those who look after the space publish it." defaultChecked={s.reviewed} />
        <fieldset>
          <legend className="text-sm font-medium">Writers</legend>
          <p className="text-sm text-muted">{s.projectId ? 'Members of the project write already. Choose viewers who may too.' : 'Besides those who look after the space.'}</p>
          {known.length ? (
            <div className="mt-2 max-h-56 overflow-y-auto rounded-md border border-line px-3 py-1" tabIndex={0} role="group" aria-label="People">
              {known.map((p) => (
                <Checkbox key={p.id} name="writerIds" value={p.id} label={fullName(p)} defaultChecked={s.writers.some((w) => w.id === p.id)} />
              ))}
            </div>
          ) : null}
        </fieldset>
        <FormError error={error} />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" busy={busy}>
            Save
          </Button>
          <ConfirmButton
            trigger={s.archived ? 'Use it again' : 'Archive'}
            title={s.archived ? `Use ${s.name} again?` : `Archive ${s.name}?`}
            description={s.archived ? 'Its writers can change it again.' : 'It stays readable, but nobody can change it.'}
            confirm={s.archived ? 'Use it again' : 'Archive'}
            tone="primary"
            onConfirm={async () => {
              await api(`/knowledge/spaces/${s.id}`, { method: 'PATCH', body: { archived: !s.archived } });
              await refresh();
            }}
          />
        </div>
      </form>
    </Panel>
  );
}
