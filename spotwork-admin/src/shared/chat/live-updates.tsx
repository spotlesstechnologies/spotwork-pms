'use client';

import { useQueryClient } from '@tanstack/react-query';
import { MessagesSquare } from 'lucide-react';
import Link from 'next/link';
import { useEffect } from 'react';
import { NavCount } from '../shell/nav-count';
import { buttonStyles } from '../ui/primitives';
import { Calls } from './call-window';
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
  return <Calls />;
}

/** Unread messages everywhere. Muted channels count only when they name the reader. */
export function useUnread() {
  const { data } = useConversations();
  return data?.items.reduce((sum, c) => sum + (c.archived ? 0 : c.muted ? c.mentions : c.unread), 0) ?? 0;
}

export const UnreadBadge = ({ collapsed }: { collapsed: boolean }) => <NavCount n={useUnread()} of="unread" collapsed={collapsed} />;

/** Messages, in the header of every page. */
export function MessagesLink() {
  const unread = useUnread();
  return (
    <Link href="/chat" aria-label={unread ? `Messages, ${unread} unread` : 'Messages'} className={buttonStyles({ variant: 'ghost', size: 'icon', className: 'relative max-sm:hidden' })}>
      <MessagesSquare aria-hidden className="size-5" />
      {unread ? (
        <span aria-hidden className="absolute top-0.5 right-0.5 min-w-5 rounded-full bg-alert px-1 text-center text-xs leading-5 font-bold text-white">
          {unread > 99 ? '99+' : unread}
        </span>
      ) : null}
    </Link>
  );
}
