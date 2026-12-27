import type { Metadata } from 'next';
import { ChoosePassword } from '@/features/choose-password';

export const metadata: Metadata = { title: 'Set up your account' };

export default function Page() {
  return <ChoosePassword purpose="invite" />;
}
