import { Injectable } from '@nestjs/common';
import { AccessService } from '../access/access.service.js';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { addDays, today } from '../common/company-day.js';
import { badRequest, conflict, notFound } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import type { Prisma, ShiftSwapState } from '../generated/prisma/client.js';
import { NotifierService } from '../notifications/notifier.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { lookedAfter } from '../workforce/workforce-access.js';
import { AHEAD, beginsAt, clashOf, holdPeople, holdShifts, inOrder, LINK, placeOf, planLink, shiftInclude, type ShiftRow, shiftWords, toColleague, warningsOf } from './shift-parts.js';
import type { AskSwapDto, DecideSwapDto, ShiftColleaguesDto, ShiftSwapDto, SwapToDecideDto } from './shift-swaps.dto.js';

const OPEN: ShiftSwapState[] = ['ASKED', 'ACCEPTED'];
/** Days for which people still see how a swap ended. */
const SHOWN = 14;
const include = { shift: { include: shiftInclude }, returnShift: { include: shiftInclude }, from: personRefSelect, to: personRefSelect } satisfies Prisma.ShiftSwapInclude;
type Row = Prisma.ShiftSwapGetPayload<{ include: typeof include }>;

/**
 * One person asks, a colleague agrees, and whoever plans for both decides. Nothing changes before that.
 * Every change to a swap first holds its shifts and then the people, as planning does.
 */
@Injectable()
export class ShiftSwapsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly notifier: NotifierService,
  ) {}

  /** What the caller asked for, and was asked. */
  async mine(me: Principal): Promise<ShiftSwapDto[]> {
    const rows = await this.prisma.shiftSwap.findMany({
      where: {
        OR: [{ fromId: me.userId }, { toId: me.userId }],
        AND: { OR: [{ closedAt: null, shift: { day: { gte: today() } } }, { closedAt: { gt: addDays(new Date(), -SHOWN) } }] },
      },
      include,
      orderBy: { id: 'desc' },
    });
    return rows.map(toSwap);
  }

  /** Those that both agreed to, for whoever plans for both. Of every week, so that none is missed. */
  async toDecide(me: Principal): Promise<SwapToDecideDto[]> {
    const rows = await this.prisma.shiftSwap.findMany({
      where: { state: 'ACCEPTED', shift: { day: { gte: today() } }, from: lookedAfter(me), to: lookedAfter(me) },
      include,
      orderBy: [{ shift: { day: 'asc' } }, { id: 'asc' }],
    });
    return Promise.all(
      rows.map(async (s) => ({
        ...toSwap(s),
        warnings: await warningsOf(this.prisma, s.toId, s.shift, [s.shiftId, s.returnShiftId]),
        returnWarnings: s.returnShift ? await warningsOf(this.prisma, s.fromId, s.returnShift, [s.shiftId, s.returnShiftId]) : [],
      })),
    );
  }

  /** Who could take this shift of the caller's, with the published shifts they could give for it. */
  async colleagues(me: Principal, shiftId: string): Promise<ShiftColleaguesDto> {
    const shift = await this.own(this.prisma, me, shiftId);
    const people = await this.prisma.user.findMany({
      where: colleaguesOf(me, shift),
      select: {
        ...personRefSelect.select,
        shifts: { where: { publishedAt: { not: null }, day: { gte: today(), lte: addDays(today(), AHEAD) } }, include: shiftInclude, orderBy: inOrder },
      },
      orderBy: [{ profile: { lastName: 'asc' } }, { id: 'asc' }],
      take: 200,
    });
    return { items: people.map((p) => ({ person: toPersonRef(p)!, shifts: p.shifts.filter((s) => !begun(s)).map(toColleague) })), total: people.length };
  }

  async ask(me: Principal, shiftId: string, { userId, returnShiftId: wanted, note = '' }: AskSwapDto): Promise<void> {
    const returnShiftId = wanted ?? null;
    await this.prisma.$transaction(async (tx) => {
      await holdShifts(tx, [shiftId, returnShiftId]);
      const shift = await this.own(tx, me, shiftId);
      if (!(await tx.user.count({ where: { AND: [{ id: userId }, colleaguesOf(me, shift)] } }))) throw badRequest('INVALID_PERSON', 'Choose someone who works in the same place.');
      const back = returnShiftId ? await tx.shift.findFirst({ where: { id: returnShiftId, userId, publishedAt: { not: null } } }) : null;
      if (returnShiftId && (!back || begun(back))) throw badRequest('INVALID_SHIFT', 'That shift is not theirs any more. Choose again.');
      if (await tx.shiftSwap.count({ where: { shiftId, state: { in: OPEN } } })) throw conflict('SWAP_OPEN', 'You have asked someone already. Take that back first.');
      await assertBothFree(tx, { fromId: me.userId, toId: userId, shift, back }, true);
      if (!(await this.deciders(tx, me.userId, userId, shift.createdById)).length) throw conflict('NO_PLANNER', 'Nobody plans for both of you, so nobody could agree to it. Ask your manager.');
      await tx.shiftSwap.create({ data: { shiftId, returnShiftId, fromId: me.userId, toId: userId, note } });
      await this.tell(tx, me, [userId], (who) => (back ? `${who} asks you to swap shifts` : `${who} asks you to take a shift`), shift);
    });
  }

  /** The colleague may change their mind until it is decided. */
  async answer(me: Principal, id: string, accept: boolean): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const swap = await this.open(tx, { id, toId: me.userId });
      if (accept) {
        if (swap.state === 'ACCEPTED') return;
        await assertBothFree(tx, { ...swap, back: swap.returnShift }, true);
      }
      await tx.shiftSwap.update({ where: { id }, data: accept ? { state: 'ACCEPTED' } : { state: 'DECLINED', closedAt: new Date() } });
      await this.tell(tx, me, [swap.fromId], (who) => (accept ? `${who} agreed to your swap. It waits for whoever plans` : `${who} cannot take your shift`), swap.shift);
      if (accept) await this.tell(tx, me, await this.deciders(tx, swap.fromId, swap.toId, swap.shift.createdById), 'A swap of shifts waits for you', swap.shift, planLink(swap.shift));
    });
  }

  async withdraw(me: Principal, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const swap = await this.open(tx, { id, fromId: me.userId });
      await tx.shiftSwap.update({ where: { id }, data: { state: 'WITHDRAWN', closedAt: new Date() } });
      await this.tell(tx, me, [swap.toId], (who) => `${who} no longer asks you to take a shift`, swap.shift);
    });
  }

  async decide(me: Principal, id: string, { approve, reason = '' }: DecideSwapDto): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const swap = await this.open(tx, { id, from: lookedAfter(me), to: lookedAfter(me) });
      if (swap.state !== 'ACCEPTED') throw conflict('SWAP_WAITS', 'Their colleague has not agreed yet.');
      if (approve) {
        const { fromId, toId, shift, returnShift: back } = swap;
        await holdPeople(tx, [fromId, toId]);
        const [theirs, others] = [await placeOf(tx, me, fromId), await placeOf(tx, me, toId)];
        await assertBothFree(tx, { fromId, toId, shift, back }, false);
        await tx.shift.update({ where: { id: shift.id }, data: { userId: toId, ...others } });
        if (back) await tx.shift.update({ where: { id: back.id }, data: { userId: fromId, ...theirs } });
      }
      await tx.shiftSwap.update({ where: { id }, data: { state: approve ? 'APPROVED' : 'REFUSED', reason, decidedById: me.userId, closedAt: new Date() } });
      if (approve) await this.lapse(tx, me, [swap.shiftId, swap.returnShiftId]);
      await this.tell(tx, me, [swap.fromId, swap.toId], approve ? 'Your swap of shifts was agreed' : 'Your swap of shifts was not agreed', swap.shift);
      await this.audit.record(tx, {
        action: approve ? 'shift.swapped' : 'shift.swap_refused',
        resourceType: 'shift',
        resourceId: swap.shiftId,
        organisationId: swap.shift.organisationId,
        metadata: { fromId: swap.fromId, toId: swap.toId, returnShiftId: swap.returnShiftId },
      });
    });
  }

  /** Whoever holds these shifts changed the plan, so what was agreed about them no longer stands. */
  async lapse(tx: Tx, me: Principal, shiftIds: (string | null)[]): Promise<void> {
    const ids = shiftIds.filter((id) => id !== null);
    const rows = await tx.shiftSwap.findMany({ where: { state: { in: OPEN }, OR: [{ shiftId: { in: ids } }, { returnShiftId: { in: ids } }] }, include: { shift: true }, orderBy: { id: 'asc' } });
    for (const s of rows) {
      // A change to its other shift may have ended it, and told them, in the meantime.
      const { count } = await tx.shiftSwap.updateMany({ where: { id: s.id, state: { in: OPEN } }, data: { state: 'LAPSED', closedAt: new Date() } });
      if (count) await this.tell(tx, me, [s.fromId, s.toId], 'A swap of shifts is off, because the plan changed', s.shift);
    }
  }

  private async own(tx: Tx, me: Principal, id: string): Promise<ShiftRow> {
    const shift = await tx.shift.findFirst({ where: { id, userId: me.userId, publishedAt: { not: null } }, include: shiftInclude });
    if (!shift || begun(shift)) throw notFound('That shift');
    return shift;
  }

  /** With both shifts held. What was read before that is read again. */
  private async open(tx: Tx, where: Prisma.ShiftSwapWhereInput): Promise<Row> {
    const found = await tx.shiftSwap.findFirst({ where });
    if (!found) throw notFound('That swap');
    await holdShifts(tx, [found.shiftId, found.returnShiftId]);
    const swap = await tx.shiftSwap.findUnique({ where: { id: found.id }, include });
    if (!swap || !OPEN.includes(swap.state)) throw conflict('SWAP_CLOSED', 'This swap has been settled already.');
    if (begun(swap.shift) || (swap.returnShift && begun(swap.returnShift))) throw conflict('SWAP_CLOSED', 'The shift has begun, so it can no longer be swapped.');
    return swap;
  }

  /** Whoever plans for both: their managers and whoever planned the shift. Failing them, those with a role that covers both. */
  private async deciders(tx: Tx, fromId: string, toId: string, plannerId: string | null): Promise<string[]> {
    const managers = await tx.employeeProfile.findMany({ where: { userId: { in: [fromId, toId] } }, select: { managerId: true } });
    const close = await this.planFor(tx, [fromId, toId], { id: { in: [...managers.map((m) => m.managerId), plannerId].filter((id) => id !== null) } });
    if (close.length) return close;
    return this.planFor(tx, [fromId, toId], { roleAssignments: { some: { role: { permissions: { some: { permissionKey: 'workforce.manage' } } } } } });
  }
  private async planFor(tx: Tx, both: string[], where: Prisma.UserWhereInput): Promise<string[]> {
    const found: string[] = [];
    for (const { id: userId } of await tx.user.findMany({ where: { AND: [where, { status: 'ACTIVE' }] }, select: { id: true } })) {
      const access = await this.access.contextFor(tx, userId);
      if ((await tx.user.count({ where: { AND: [{ id: { in: both } }, lookedAfter({ userId, access })] } })) === both.length) found.push(userId);
    }
    return found;
  }

  private tell(tx: Tx, me: Principal, people: string[], title: string | ((who: string) => string), shift: ShiftRow | Prisma.ShiftGetPayload<object>, link = LINK) {
    return this.notifier.tell(tx, people, { topic: 'EVENTS', by: me.userId, title, detail: shiftWords(shift), link });
  }
}

const begun = (s: Parameters<typeof beginsAt>[0]) => beginsAt(s) <= new Date();

/** Those who mainly work where the shift is. */
const colleaguesOf = (me: Principal, { organisationId, departmentId }: { organisationId: string; departmentId: string | null }): Prisma.UserWhereInput => ({
  id: { not: me.userId },
  status: 'ACTIVE',
  profile: { employmentType: { not: 'GUEST' } },
  memberships: { some: { isPrimary: true, organisationId, ...(departmentId ? { departmentId } : {}) } },
});

/** `known`: say nothing of drafts, which only planners may know of. */
async function assertBothFree(tx: Tx, { fromId, toId, shift, back }: { fromId: string; toId: string; shift: ShiftRow; back: Prisma.ShiftGetPayload<object> | null }, known: boolean) {
  const except = [shift.id, back?.id ?? null];
  const clash = await clashOf(tx, toId, shift, { except, known });
  if (clash) throw conflict('SHIFT_OVERLAP', `Whoever would take it already works then: ${shiftWords(clash)}.`);
  const other = back ? await clashOf(tx, fromId, back, { except, known }) : undefined;
  if (other) throw conflict('SHIFT_OVERLAP', `Whoever asked for the swap already works then: ${shiftWords(other)}.`);
}

const toSwap = (s: Row): ShiftSwapDto => ({
  id: s.id,
  state: s.state,
  shift: toColleague(s.shift),
  returnShift: s.returnShift ? toColleague(s.returnShift) : null,
  from: toPersonRef(s.from)!,
  to: toPersonRef(s.to)!,
  note: s.note,
  reason: s.reason,
  createdAt: s.createdAt,
});
