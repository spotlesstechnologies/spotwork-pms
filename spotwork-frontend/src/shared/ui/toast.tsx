'use client';

import { create } from 'zustand';

const useToasts = create<{ items: { id: number; text: string }[] }>(() => ({ items: [] }));
let next = 0;

/** Confirms something that worked, in place of the last one: a pile would cover the page. Failures belong beside the control that failed. */
export function toast(text: string) {
  const id = ++next;
  useToasts.setState({ items: [{ id, text }] });
  setTimeout(() => useToasts.setState((s) => ({ items: s.items.filter((t) => t.id !== id) })), 5000);
}

export function Toaster() {
  const items = useToasts((s) => s.items);
  return (
    <div role="status" className="pointer-events-none fixed top-20 left-1/2 z-[60] grid w-max max-w-[min(24rem,calc(100vw-2rem))] -translate-x-1/2 justify-items-center gap-2">
      {items.map((t) => (
        <p key={t.id} className="rounded-md bg-ink px-4 py-3 text-canvas shadow-lg">
          {t.text}
        </p>
      ))}
    </div>
  );
}
