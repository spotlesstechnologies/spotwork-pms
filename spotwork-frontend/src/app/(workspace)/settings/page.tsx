import type { Metadata } from 'next';
import { ProfileSettings } from '@/features/profile-settings';
import { SecuritySettings } from '@/shared/account/security';
import { PageHeader } from '@/shared/ui/primitives';

export const metadata: Metadata = { title: 'Settings' };

export default function Page() {
  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid max-w-3xl gap-6">
        <ProfileSettings />
        <SecuritySettings />
      </div>
    </>
  );
}
