import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { ChatFrame } from '@/features/chat/chat';

export const metadata: Metadata = { title: 'Chat' };

export default function ChatLayout({ children }: { children: ReactNode }) {
  return <ChatFrame>{children}</ChatFrame>;
}
