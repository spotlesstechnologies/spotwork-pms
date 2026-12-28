import type { Metadata } from 'next';
import { Notifications } from '@/shared/work/notifications';

export const metadata: Metadata = { title: 'Notifications' };

export default function Page() {
  return <Notifications />;
}
