import type { Metadata } from 'next';
import { HrCases } from '@/features/hr-cases';

export const metadata: Metadata = { title: 'HR cases' };

export default function Page() {
  return <HrCases />;
}
