import type { Metadata } from 'next';
import { RequestTypes } from '@/features/request-types';

export const metadata: Metadata = { title: 'Kinds of request' };

export default function Page() {
  return <RequestTypes />;
}
