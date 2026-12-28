'use client';

import * as Radix from '@radix-ui/react-dialog';
import { Maximize2, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { type ReactNode, Suspense, useCallback } from 'react';
import { Button, buttonStyles } from '../ui/primitives';
import { OpenTask } from './task-list';
import { BesideTask, Task, type TaskButtons } from './task';

/** The open task is part of the address, so that it can be shared and the back button closes it. */
function show(ref: string | null) {
  const query = new URLSearchParams(window.location.search);
  if (ref) query.set('task', ref);
  else query.delete('task');
  const address = `${window.location.pathname}${query.size ? `?${query}` : ''}`;
  if (ref) window.history.pushState(null, '', address);
  else window.history.replaceState(null, '', address);
}

export function TaskDrawer({ Beside, children }: { /** Buttons that only this app has for a task. */ Beside?: TaskButtons; children: ReactNode }) {
  const path = usePathname();
  const open = useCallback((ref: string) => show(ref), []);
  // On the page of a task, links to others lead to their pages.
  const alone = path.startsWith('/tasks/');
  return (
    <BesideTask value={Beside ?? null}>
      <OpenTask value={alone ? null : open}>
        {children}
        {alone ? null : (
          <Suspense>
            <Drawer />
          </Suspense>
        )}
      </OpenTask>
    </BesideTask>
  );
}

function Drawer() {
  const ref = useSearchParams().get('task');
  return (
    <Radix.Root open={Boolean(ref)} onOpenChange={(next) => next || show(null)}>
      <Radix.Portal>
        <Radix.Overlay className="fixed inset-0 z-40 bg-black/35" />
        <Radix.Content
          aria-describedby={undefined}
          // While names are offered in a comment, Escape puts those away and not the whole task.
          onEscapeKeyDown={(e) => (e.target instanceof Element && e.target.hasAttribute('aria-activedescendant') ? e.preventDefault() : undefined)}
          className="fixed inset-y-0 right-0 z-40 flex w-full max-w-2xl flex-col border-l border-line bg-canvas shadow-xl"
        >
          <div className="flex shrink-0 items-center gap-2 border-b border-line bg-surface px-4 py-2">
            <Radix.Title className="mr-auto text-sm font-semibold text-muted">Task {ref}</Radix.Title>
            <Link href={`/tasks/${ref}`} className={buttonStyles({ variant: 'ghost', size: 'sm' })}>
              <Maximize2 aria-hidden /> Open its page
            </Link>
            <Radix.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Close task">
                <X />
              </Button>
            </Radix.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5" tabIndex={0} role="group" aria-label="Task details">
            {ref ? <Task key={ref} taskRef={ref} /> : null}
          </div>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
