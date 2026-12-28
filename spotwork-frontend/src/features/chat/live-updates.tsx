'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { NavCount } from '@/shared/shell/nav-count';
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

export const UnreadBadge = ({ collapsed }: { collapsed: boolean }) => <NavCount n={useUnread()} of="unread" collapsed={collapsed} />;
