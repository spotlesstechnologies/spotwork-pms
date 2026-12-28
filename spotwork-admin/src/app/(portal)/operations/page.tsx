import type { Metadata } from 'next';
import { Operations } from '@/features/operations';

export const metadata: Metadata = { title: 'Operations Command' };

export default function Page() {
  return <Operations />;
}
