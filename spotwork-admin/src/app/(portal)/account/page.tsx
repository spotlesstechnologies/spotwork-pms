import { redirect } from 'next/navigation';

/** Where the account was before it became a part of the settings. */
export default function Page() {
  redirect('/settings');
}
