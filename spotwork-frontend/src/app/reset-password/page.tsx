import type { Metadata } from 'next';
import { ChoosePassword } from '@/features/choose-password';

export const metadata: Metadata = { title: 'Choose a new password' };

export default function Page() {
  return <ChoosePassword purpose="reset" />;
}
