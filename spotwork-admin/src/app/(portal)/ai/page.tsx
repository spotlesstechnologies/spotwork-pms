import type { Metadata } from 'next';
import { Assistant } from '@/features/planned';

export const metadata: Metadata = { title: 'SpotWork AI' };

export default function Page() {
  return <Assistant />;
}
