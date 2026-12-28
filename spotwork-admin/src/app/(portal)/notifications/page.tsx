import type { Metadata } from 'next';
import { STAFF_ONLY } from '@/features/staff-only';
import { Notifications } from '@/shared/work/notifications';

export const metadata: Metadata = { title: 'Notifications' };

export default function Page() {
  return <Notifications staffOnly={STAFF_ONLY} />;
}
