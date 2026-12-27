import { FoundMessages } from '@/features/chat/chat';

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { q } = await searchParams;
  return <FoundMessages words={typeof q === 'string' ? q : ''} />;
}
