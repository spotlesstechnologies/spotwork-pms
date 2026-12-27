import type { Metadata } from 'next';
import { Meetings } from '@/features/events';

export const metadata: Metadata = { title: 'Meetings' };

export default function Page() {
  return <Meetings />;
}
