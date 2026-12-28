'use client';

import * as Menu from '@radix-ui/react-dropdown-menu';
import { useQuery } from '@tanstack/react-query';
import { CalendarOff, ChevronDown, ClipboardPen, FolderPlus, Hash, type LucideIcon, MessageSquarePlus, NotebookPen, Plus, Presentation, Stamp, Video } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { create } from 'zustand';
import { api, type Schemas } from '@/shared/lib/api';
import { cn } from '@/shared/lib/cn';
import { useCan } from '@/shared/lib/session';
import { menuBox, menuItem } from '@/shared/shell/app-shell';
import { Loading } from '@/shared/ui/data';
import { Field, Select } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Button, buttonStyles, Notice } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { NewChannel, NewConversation } from './chat/start';
import { NewEvent } from './events';
import { NewProject } from './projects';
import { AskLeave } from './leave';
import { useNewNote } from './notes';
import { NewRequest } from './requests';
import { TaskFields, useCreateTask } from './task-form';
import { NewWhiteboard } from './whiteboards';

type Kind = 'task' | 'project' | 'event' | 'message' | 'channel' | 'request' | 'leave' | 'whiteboard';

/** One dialog, whichever button, shortcut or search result opened it. */
const useOpened = create<{ kind: Kind | null }>(() => ({ kind: null }));

export interface Creation {
  name: string;
  icon: LucideIcon;
  keys?: string;
  start: () => void;
}
/** What this person may start. The API decides again when they do. */
export function useCreations(): Creation[] {
  const can = useCan();
  const router = useRouter();
  const newNote = useNewNote();
  const open = (kind: Kind) => () => useOpened.setState({ kind });
  return [
    { name: 'New task', icon: Plus, keys: 'c t', start: open('task') },
    { name: 'Schedule meeting', icon: Video, keys: 'c e', start: open('event') },
    { name: 'Submit report', icon: ClipboardPen, keys: 'c r', start: () => router.push('/reports') },
    { name: 'New request', icon: Stamp, keys: 'c q', start: open('request') },
    { name: 'Ask for leave', icon: CalendarOff, keys: 'c l', start: open('leave') },
    { name: 'New note', icon: NotebookPen, keys: 'c n', start: () => void newNote().catch((e: unknown) => toast(e instanceof Error ? e.message : 'The note could not be made. Try again.')) },
    { name: 'New whiteboard', icon: Presentation, keys: 'c w', start: open('whiteboard') },
    ...(can('project.create') ? [{ name: 'New project', icon: FolderPlus, keys: 'c p', start: open('project') }] : []),
    ...(can('employee.read') ? [{ name: 'New message', icon: MessageSquarePlus, keys: 'c m', start: open('message') }] : []),
    { name: 'New channel', icon: Hash, start: open('channel') },
  ];
}

export const NewTaskButton = () => (
  <Button onClick={() => useOpened.setState({ kind: 'task' })}>
    <Plus aria-hidden /> New task
  </Button>
);

export function CreateMenu() {
  const creations = useCreations();
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger className={cn(buttonStyles(), 'max-sm:size-10 max-sm:px-0')}>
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
  const opened = { open: true, onOpenChange: (open: boolean) => (open ? undefined : useOpened.setState({ kind: null })) };
  switch (kind) {
    case 'task':
      return <NewTaskAnywhere {...opened} />;
    case 'project':
      return <NewProject {...opened} />;
    case 'event':
      return <NewEvent {...opened} />;
    case 'message':
      return <NewConversation {...opened} />;
    case 'channel':
      return <NewChannel {...opened} />;
    case 'request':
      return <NewRequest {...opened} />;
    case 'leave':
      return <AskLeave {...opened} />;
    case 'whiteboard':
      return <NewWhiteboard {...opened} />;
    default:
      return null;
  }
}

/** A task belongs to a project, which decides who can do it. The one on screen is chosen already. */
function NewTaskAnywhere({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const here = /^\/projects\/([^/]+)/.exec(usePathname())?.[1] ?? '';
  const [projectId, setProjectId] = useState(here);
  const createTask = useCreateTask();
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
      open={open}
      onOpenChange={onOpenChange}
      title="Create a task"
      submit="Create task"
      onSubmit={async (values, data) => {
        if (!chosen) throw new Error('Choose a project first.');
        const task = await createTask(chosen.id, values, data);
        toast(`${task.ref} created`);
      }}
    >
      <Field label="Project" hint={projects.data && !projects.data.items.length ? 'You are not in any open project yet. A project manager can add you to one.' : undefined}>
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
      {chosen ? chosen.canContribute ? <TaskFields key={chosen.id} project={chosen} /> : <Notice tone="warn">You can read this project but not add tasks to it.</Notice> : null}
    </FormDialog>
  );
}
