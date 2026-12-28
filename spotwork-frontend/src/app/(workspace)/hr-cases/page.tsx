import type { Metadata } from 'next';
import { MyHrCases } from '@/features/my-hr-cases';

export const metadata: Metadata = { title: 'Talk to HR' };

export default function Page() {
  return <MyHrCases />;
}
