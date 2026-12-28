import type { Metadata } from 'next';
import { AssistantSettings } from '@/features/assistant';

export const metadata: Metadata = { title: 'SpotWork AI' };

export default function Page() {
  return <AssistantSettings />;
}
