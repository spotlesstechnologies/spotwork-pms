import type { Metadata } from 'next';
import { Finance } from '@/features/planned';

export const metadata: Metadata = { title: 'Finance' };

export default function Page() {
  return <Finance />;
}
