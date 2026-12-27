'use client';

import { create } from 'zustand';

const useToasts = create<{ items: { id: number; text: string }[] }>(() => ({ items: [] }));
let next = 0;

/** Confirms something that worked. Failures belong beside the control that failed. */
export function toast(text: string) {
  const id = ++next;
  useToasts.setState((s) => ({ items: [...s.items, { id, text }] }));
  setTimeout(() => useToasts.setState((s) => ({ items: s.items.filter((t) => t.id !== id) })), 5000);
}

export function Toaster() {
  const items = useToasts((s) => s.items);
  return (
    <div role="status" className="pointer-events-none fixed right-4 bottom-4 z-[60] grid max-w-sm gap-2">
      {items.map((t) => (
        <p key={t.id} className="rounded-md bg-ink px-4 py-3 text-canvas shadow-lg">
          {t.text}
        </p>
      ))}
    </div>
  );
}
