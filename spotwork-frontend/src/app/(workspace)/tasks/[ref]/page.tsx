import type { Metadata } from 'next';
import { Task } from '@/shared/work/task';

type Props = { params: Promise<{ ref: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await params).ref };
}

export default async function Page({ params }: Props) {
  return <Task taskRef={(await params).ref} />;
}
