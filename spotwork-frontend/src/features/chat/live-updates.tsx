'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { cn } from '@/shared/lib/cn';
import { applyEvent, useConversations } from './data';
import { connect } from './live';

/** Holds the live connection for as long as someone is signed in. */
export function LiveUpdates() {
  const queries = useQueryClient();
  useEffect(() => {
    const close = connect((event) => applyEvent(queries, event));
    // The network can come and go without the connection noticing.
    const back = () => applyEvent(queries, { type: 'refresh' });
    window.addEventListener('online', back);
    return () => {
      window.removeEventListener('online', back);
      close();
    };
  }, [queries]);
  return null;
}

/** Unread messages everywhere. Muted channels count only when they name the reader. */
export function useUnread() {
  const { data } = useConversations();
  return data?.items.reduce((sum, c) => sum + (c.archived ? 0 : c.muted ? c.mentions : c.unread), 0) ?? 0;
}

export function UnreadBadge({ collapsed }: { collapsed: boolean }) {
  const n = useUnread();
  if (!n) return null;
  return (
    <span className={cn('ml-auto rounded-full bg-spot px-2 py-0.5 text-xs leading-4 font-bold text-nav', collapsed && 'lg:absolute lg:top-0 lg:right-0 lg:px-1.5')}>
      {n > 99 ? '99+' : n}
      <span className="sr-only"> unread</span>
    </span>
  );
}
