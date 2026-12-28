import type { Metadata } from 'next';
import { CalendarAddress, Keys } from '@/features/connections';
import { MyData } from '@/features/my-data';
import { NotificationSettings } from '@/features/notifications/settings';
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
        <NotificationSettings />
        <CalendarAddress />
        <SecuritySettings />
        <Keys />
        <MyData />
      </div>
    </>
  );
}
