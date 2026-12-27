import { ConversationScreen } from '@/features/chat/conversation';

const one = (value: string | string[] | undefined) => (typeof value === 'string' ? value : undefined);

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const { thread, message } = await searchParams;
  return <ConversationScreen key={id} id={id} threadId={one(thread)} messageId={one(message)} />;
}
