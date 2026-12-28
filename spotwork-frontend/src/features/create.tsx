'use client';

import * as Menu from '@radix-ui/react-dropdown-menu';
import { CalendarOff, ChevronDown, ClipboardPen, FolderPlus, Hash, type LucideIcon, MessageSquarePlus, NotebookPen, Plus, Presentation, Stamp, Video } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { create } from 'zustand';
import { cn } from '@/shared/lib/cn';
import { useCan } from '@/shared/lib/session';
import { menuBox, menuItem } from '@/shared/shell/app-shell';
import { Button, buttonStyles } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { NewChannel, NewConversation, useMakesChannels } from '@/shared/chat/start';
import { NewEvent } from '@/shared/work/events';
import { NewProject } from '@/shared/work/new-project';
import { AskLeave } from './leave';
import { useNewNote } from './notes';
import { NewRequest } from '@/shared/work/requests';
import { NewTaskAnywhere } from '@/shared/work/new-task-anywhere';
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
  const makesChannels = useMakesChannels();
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
    ...(makesChannels ? [{ name: 'New channel', icon: Hash, start: open('channel') }] : []),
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
