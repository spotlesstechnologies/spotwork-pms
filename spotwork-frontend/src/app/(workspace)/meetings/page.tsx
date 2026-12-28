import type { Metadata } from 'next';
import { Meetings } from '@/shared/work/events';

export const metadata: Metadata = { title: 'Meetings' };

export default function Page() {
  return <Meetings />;
}
