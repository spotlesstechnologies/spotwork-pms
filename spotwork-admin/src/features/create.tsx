'use client';

import * as Menu from '@radix-ui/react-dropdown-menu';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, FolderPlus, Hash, type LucideIcon, MessageSquarePlus, Plus, TriangleAlert, UserPlus, Video } from 'lucide-react';
import { useState } from 'react';
import { create } from 'zustand';
import { NewChannel, NewConversation, useMakesChannels } from '@/shared/chat/start';
import { api, type Schemas } from '@/shared/lib/api';
import { cn } from '@/shared/lib/cn';
import { useCan } from '@/shared/lib/session';
import { menuBox, menuItem, useOrganisationFilter } from '@/shared/shell/app-shell';
import { Loading } from '@/shared/ui/data';
import { Field, Select } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { buttonStyles, Notice } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { NewEvent } from '@/shared/work/events';
import { NewProject } from '@/shared/work/new-project';
import { NewTaskAnywhere } from '@/shared/work/new-task-anywhere';
import { riskBody, RiskFields } from '@/shared/work/risk-form';
import { useRefreshWork } from '@/shared/work/task-form';
import { Invite } from './employees';

type Kind = 'task' | 'project' | 'person' | 'event' | 'risk' | 'message' | 'channel';

/** One dialog, whichever button, shortcut or search result opened it. */
const useOpened = create<{ kind: Kind | null }>(() => ({ kind: null }));
export const startNew = (kind: Kind) => useOpened.setState({ kind });

/** What this person may start. The API decides again when they do. */
export function useCreations(): { name: string; icon: LucideIcon; keys: string; start: () => void }[] {
  const can = useCan();
  const makesChannels = useMakesChannels();
  const all: [may: boolean, kind: Kind, name: string, icon: LucideIcon, keys: string][] = [
    [can('project.read'), 'task', 'Assign task', Plus, 'c t'],
    [can('project.create'), 'project', 'Create project', FolderPlus, 'c p'],
    [can('employee.manage') && can('role.assign'), 'person', 'Add employee', UserPlus, 'c e'],
    [true, 'event', 'Schedule meeting', Video, 'c m'],
    [can('project.read'), 'risk', 'Register risk', TriangleAlert, 'c r'],
    [can('employee.read'), 'message', 'New message', MessageSquarePlus, 'c h'],
    [makesChannels, 'channel', 'New channel', Hash, 'c n'],
  ];
  return all.filter(([may]) => may).map(([, kind, name, icon, keys]) => ({ name, icon, keys, start: () => startNew(kind) }));
}

export function CreateMenu() {
  const creations = useCreations();
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger className={cn(buttonStyles({ variant: 'gold' }), 'max-sm:size-10 max-sm:px-0')}>
        <Plus aria-hidden /> <span className="max-sm:sr-only">Create</span> <ChevronDown aria-hidden className="max-sm:hidden" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={6} className={cn(menuBox, 'w-56')} onCloseAutoFocus={(e) => (useOpened.getState().kind ? e.preventDefault() : undefined)}>
          {creations.map((c) => (
            <Menu.Item key={c.name} className={menuItem} onSelect={c.start}>
              <c.icon aria-hidden className="text-muted" /> {c.name}
            </Menu.Item>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

export function CreateDialogs() {
  const kind = useOpened((s) => s.kind);
  const organisationId = useOrganisationFilter();
  const opened = { open: true, onOpenChange: (open: boolean) => (open ? undefined : useOpened.setState({ kind: null })) };
  switch (kind) {
    case 'task':
      return <NewTaskAnywhere {...opened} />;
    case 'project':
      return <NewProject {...opened} />;
    case 'person':
      return <Invite organisationId={organisationId} {...opened} />;
    case 'event':
      return <NewEvent {...opened} />;
    case 'risk':
      return <NewRisk {...opened} />;
    case 'message':
      return <NewConversation {...opened} />;
    case 'channel':
      return <NewChannel {...opened} />;
    default:
      return null;
  }
}

/** A risk belongs to a project, whose people can watch over it. */
function NewRisk(opened: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [projectId, setProjectId] = useState('');
  const refresh = useRefreshWork();
  const projects = useQuery({
    queryKey: ['projects', 'choice'],
    queryFn: () => api<Schemas['ProjectPageDto']>('/projects', { query: { state: 'OPEN', pageSize: 100 } }),
  });
  const project = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => api<Schemas['ProjectDto']>(`/projects/${projectId}`),
    enabled: Boolean(projectId),
  });
  const chosen = projectId ? project.data : undefined;
  return (
    <FormDialog
      {...opened}
      title="Register a risk"
      description="Something that may happen, and would harm the project if it did."
      submit="Add risk"
      onSubmit={async (values) => {
        if (!chosen) throw new Error('Choose a project first.');
        await api(`/projects/${chosen.id}/risks`, { method: 'POST', body: riskBody(values) });
        await refresh();
        toast('Risk added');
      }}
    >
      <Field label="Project">
        {/* No name, so it is not sent as a part of the risk. */}
        <Select required value={projectId} onChange={(e) => setProjectId(e.target.value)}>
          <option value="">Choose one</option>
          {projects.data?.items.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}, {p.organisation.name}
            </option>
          ))}
        </Select>
      </Field>
      {projectId && project.isPending ? <Loading rows={4} /> : null}
      {project.isError ? <Notice tone="bad">That project could not be loaded.</Notice> : null}
      {chosen ? chosen.canContribute ? <RiskFields key={chosen.id} project={chosen} /> : <Notice tone="warn">You can read this project but not add risks to it.</Notice> : null}
    </FormDialog>
  );
}
