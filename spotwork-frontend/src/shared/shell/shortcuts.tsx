'use client';

import { CircleQuestionMark } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { usePreferences } from '../lib/preferences';
import { Dialog } from '../ui/dialog';
import { Checkbox, Field, Input } from '../ui/form';
import { Button } from '../ui/primitives';

export interface Shortcut {
  /** One key, or two pressed one after the other, such as "g c". */
  keys: string;
  name: string;
  run: () => void;
}

const typing = (at: EventTarget | null) =>
  at instanceof HTMLElement && (at.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName));

/**
 * Plain letters, so that nothing of the browser's or the system's is taken over.
 * They can be switched off, as people who dictate or press keys by accident need.
 */
export function useShortcuts(shortcuts: Shortcut[]) {
  const on = usePreferences((s) => s.shortcuts);
  const latest = useRef(shortcuts);
  useEffect(() => {
    latest.current = shortcuts;
  });
  useEffect(() => {
    if (!on) return;
    let first = '';
    let at = 0;
    const press = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.defaultPrevented || typing(e.target)) return;
      if (document.querySelector('[role=dialog],[role=menu]')) return;
      const key = e.key.toLowerCase();
      const two = Date.now() - at < 1500 ? `${first} ${key}` : '';
      const found = latest.current.find((s) => s.keys === two) ?? latest.current.find((s) => s.keys === key);
      first = found ? '' : key;
      at = Date.now();
      if (!found) return;
      e.preventDefault();
      found.run();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [on]);
}

export function Help({ shortcuts, open, onOpenChange }: { shortcuts: Shortcut[]; open: boolean; onOpenChange: (open: boolean) => void }) {
  const on = usePreferences((s) => s.shortcuts);
  const setShortcuts = usePreferences((s) => s.setShortcuts);
  const [search, setSearch] = useState('');
  const all = [{ keys: 'Ctrl K', name: 'Search, or go anywhere' }, ...shortcuts];
  const found = all.filter((s) => s.name.toLowerCase().includes(search.trim().toLowerCase()));
  return (
    <>
      <Button variant="ghost" size="icon" className="max-sm:hidden" aria-label="Keyboard shortcuts" onClick={() => onOpenChange(true)}>
        <CircleQuestionMark className="size-5" />
      </Button>
      <Dialog open={open} onOpenChange={onOpenChange} title="Keyboard shortcuts" description="Press the keys one after the other. They do nothing while you are typing.">
        <div className="grid gap-4">
          <Field label="Find a shortcut">
            <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
          </Field>
          <dl className="grid max-h-72 overflow-y-auto" tabIndex={0} aria-label="Shortcuts">
            {found.map((s) => (
              <div key={s.keys} className="flex items-center justify-between gap-4 border-b border-line py-2 last:border-0">
                <dt>{s.name}</dt>
                <dd className="flex gap-1">
                  {s.keys.split(' ').map((k) => (
                    <kbd key={k} className="min-w-7 rounded border border-control bg-sunken px-1.5 py-0.5 text-center font-sans text-xs font-semibold uppercase">
                      {k}
                    </kbd>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
          {found.length ? null : <p className="text-muted">No shortcut does that.</p>}
          <Checkbox label="Use letter shortcuts" hint="Ctrl K always works" checked={on} onChange={(e) => setShortcuts(e.target.checked)} />
        </div>
      </Dialog>
    </>
  );
}
