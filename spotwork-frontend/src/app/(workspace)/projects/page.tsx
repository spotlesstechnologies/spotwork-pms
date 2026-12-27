import type { Metadata } from 'next';
import { Projects } from '@/features/projects';

export const metadata: Metadata = { title: 'Projects' };

export default function Page() {
  return <Projects />;
}
