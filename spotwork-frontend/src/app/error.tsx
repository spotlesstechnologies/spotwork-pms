'use client';

import { AuthCard } from '@/shared/account/auth-card';
import { Button } from '@/shared/ui/primitives';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <AuthCard title="This page stopped working" description="Try again. If it keeps happening, contact your administrator.">
      <Button onClick={reset}>Try again</Button>
    </AuthCard>
  );
}
