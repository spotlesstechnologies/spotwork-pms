import type { Metadata } from 'next';
import { Workload } from '@/shared/work/workload';

export const metadata: Metadata = { title: 'Workload' };

export default function Page() {
  return <Workload />;
}
