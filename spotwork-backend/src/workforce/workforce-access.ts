import type { Principal } from '../access/decorators.js';
import type { Prisma } from '../generated/prisma/client.js';

/** Whose leave, attendance and timesheets the caller may read: direct reports, and those a role covers. */
export const lookedAfter = (me: Pick<Principal, 'userId' | 'access'>): Prisma.UserWhereInput => ({
  id: { not: me.userId },
  OR: [{ profile: { managerId: me.userId } }, me.access.userWhere('workforce.manage', { primary: true })],
});
