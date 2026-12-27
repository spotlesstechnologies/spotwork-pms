import type { Metadata } from 'next';
import { People } from '@/features/people';

export const metadata: Metadata = { title: 'Employees' };

export default function Page() {
  return <People />;
}
