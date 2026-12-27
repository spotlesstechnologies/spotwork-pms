export class PersonRefDto {
  id: string;
  firstName: string;
  lastName: string;
  jobTitle: string;
}

export const personRefSelect = {
  select: { id: true, profile: { select: { firstName: true, lastName: true, jobTitle: true } } },
} as const;

export function toPersonRef(
  user: { id: string; profile: { firstName: string; lastName: string; jobTitle: string } | null } | null,
): PersonRefDto | null {
  return user?.profile ? { id: user.id, ...user.profile } : null;
}
