import type { Principal } from '../access/decorators.js';
import { today } from '../common/company-day.js';
import { badRequest } from '../common/errors.js';
import type { ApproverRule, Prisma } from '../generated/prisma/client.js';
import type { Tx } from '../prisma/prisma.service.js';

export interface Stage {
  name: string;
  approver: ApproverRule;
  personId: string | null;
}
export const LINE_MANAGER: Stage[] = [{ name: 'Line manager', approver: 'LINE_MANAGER', personId: null }];

/** Longer than any real chain of managers, and stops at a loop. */
const MOST_LEVELS = 12;

/** The first active person at or above `start`, never `except`. */
export async function firstAbove(tx: Tx, start: string | null | undefined, except: string): Promise<string | null> {
  let id = start ?? null;
  for (let level = 0; id && level < MOST_LEVELS; level++) {
    const user = await tx.user.findUnique({ where: { id }, select: { status: true, profile: { select: { managerId: true } } } });
    if (user?.status === 'ACTIVE' && id !== except) return id;
    id = user?.profile?.managerId ?? null;
  }
  return null;
}

/**
 * Names a person for each stage, as things are today. Nobody approves their own
 * request: it goes to whoever is above them. Someone in two stages is asked once.
 */
export async function routeFor(tx: Tx, requesterId: string, stages: Stage[]): Promise<{ name: string; approverId: string }[]> {
  const requester = await tx.user.findUniqueOrThrow({
    where: { id: requesterId },
    select: { profile: { select: { managerId: true } }, memberships: { where: { isPrimary: true }, select: { department: { select: { headId: true } } } } },
  });
  const managerId = requester.profile?.managerId;
  const wanted = { LINE_MANAGER: managerId, DEPARTMENT_HEAD: requester.memberships[0]?.department?.headId ?? managerId };
  const steps: { name: string; approverId: string }[] = [];
  for (const { name, approver, personId } of stages) {
    const approverId = await firstAbove(tx, approver === 'PERSON' ? personId : wanted[approver], requesterId);
    if (!approverId) throw badRequest('NO_APPROVER', `Nobody can decide the stage "${name}" for you. Ask HR to set your line manager, or an administrator to name an approver.`);
    if (!steps.some((s) => s.approverId === approverId)) steps.push({ name, approverId });
  }
  return steps;
}

const now = () => ({ startDate: { lte: today() }, endDate: { gte: today() } });

/** Colleagues the caller decides for today. */
export async function standingInFor(tx: Tx, userId: string): Promise<string[]> {
  const rows = await tx.delegation.findMany({ where: { delegateId: userId, ...now() }, select: { userId: true } });
  return rows.map((r) => r.userId);
}

/** Whoever decides for someone today, if anyone. */
export async function standInOf(tx: Tx, userId: string): Promise<string | null> {
  return (await tx.delegation.findFirst({ where: { userId, ...now(), delegate: { status: 'ACTIVE' } }, select: { delegateId: true } }))?.delegateId ?? null;
}

export const waitingFor = (me: Principal, others: string[]): Prisma.WorkRequestWhereInput => ({
  status: 'PENDING',
  requesterId: { not: me.userId },
  approverId: { in: [me.userId, ...others] },
});

/**
 * Those taking part always see a request. Whoever runs requests sees the rest
 * for people who mainly work there, except confidential ones and those without
 * a kind, such as leave, which belong to HR.
 */
export const visibleRequests = (me: Principal, others: string[]): Prisma.WorkRequestWhereInput => ({
  OR: [
    { requesterId: me.userId },
    { steps: { some: { approverId: me.userId } } },
    { events: { some: { actorId: me.userId } } },
    waitingFor(me, others),
    managedRequests(me),
  ],
});
export const managedRequests = (me: Principal): Prisma.WorkRequestWhereInput => ({
  type: { confidential: false },
  requester: me.access.userWhere('request.manage', { primary: true }),
});
