import Link from 'next/link';
import { fullName } from '@/shared/lib/format';
import { Avatar } from '@/shared/ui/primitives';

export function PersonLink({ person, plain }: {
  person: { id: string; firstName: string; lastName: string; jobTitle: string };
  /** For people the viewer may know of but not open. */
  plain?: boolean;
}) {
  const content = (
    <>
      <Avatar person={person} />
      <span className="min-w-0">
        <span className="block truncate font-medium">{fullName(person)}</span>
        <span className="block truncate text-sm text-muted">{person.jobTitle}</span>
      </span>
    </>
  );
  const layout = '-mx-2 flex min-w-0 items-center gap-3 rounded-md px-2 py-2';
  return plain ? (
    <div className={layout}>{content}</div>
  ) : (
    <Link href={`/people/${person.id}`} className={`${layout} hover:bg-sunken`}>
      {content}
    </Link>
  );
}
