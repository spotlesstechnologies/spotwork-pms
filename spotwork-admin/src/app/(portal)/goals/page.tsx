import type { Metadata } from 'next';
import { Performance } from '@/features/performance';

export const metadata: Metadata = { title: 'Performance & KPIs' };

export default function Page() {
  return <Performance />;
}
