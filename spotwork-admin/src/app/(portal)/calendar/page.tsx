import type { Metadata } from 'next';
import { CalendarPage } from '@/shared/work/calendar';

export const metadata: Metadata = { title: 'Calendar' };

export default function Page() {
  return <CalendarPage />;
}
