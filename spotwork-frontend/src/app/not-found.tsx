import Link from 'next/link';
import { AuthCard } from '@/shared/account/auth-card';

export default function NotFound() {
  return (
    <AuthCard title="Page not found" description="The address may be wrong, or the page may have moved.">
      <Link href="/" className="font-semibold text-primary underline">
        Go to the start page
      </Link>
    </AuthCard>
  );
}
