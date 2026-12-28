import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import type { Principal } from '../access/decorators.js';
import { conflict, notFound } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import { ENV, type Env } from '../config/env.js';
import type { CallOutcome, Prisma } from '../generated/prisma/client.js';
import { GONE_AFTER, LiveService } from '../live/live.service.js';
import { NotifierService } from '../notifications/notifier.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import type { CallDto, CallListDto, CallSetupDto, SendSignalDto, SignalListDto, SignalQuery, StartCallDto } from './calls.dto.js';

/** How long a browser lets it ring. The server waits a little longer, in case that browser is gone. */
const RING_SECONDS = 40;
const RING_LIMIT = 50_000;
/** Browsers say every 20 seconds that they are still in the call. */
const SILENT_LIMIT = 90_000;
/** Only what is needed to tell how a call ended. No history of who called whom is kept. */
const KEEP = 24 * 3_600_000;
const EVERY = 15_000;
const RELAY_HOURS = 12;

const include = { caller: personRefSelect, callee: personRefSelect } satisfies Prisma.CallInclude;
type Row = Prisma.CallGetPayload<{ include: typeof include }>;
const current = { state: { not: 'ENDED' as const } };

/**
 * Sound and pictures go straight from one browser to the other, encrypted. This
 * only rings, keeps the state both agree on, and carries their introductions.
 */
@Injectable()
export class CallsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('Calls');
  private timer?: NodeJS.Timeout;

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly live: LiveService,
    private readonly notifier: NotifierService,
  ) {}

  onApplicationBootstrap() {
    // Tests call `sweep` themselves.
    if (this.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.sweep().catch((e: unknown) => this.logger.error(e)), EVERY).unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  setup(me: Principal): CallSetupDto {
    const list = (urls: string) => urls.split(',').map((u) => u.trim()).filter(Boolean);
    const [stun, turn] = [list(this.env.STUN_URLS), list(this.env.TURN_URLS)];
    // The name says when it runs out, and the relay checks it against the same secret.
    const username = `${Math.floor(Date.now() / 1000) + RELAY_HOURS * 3600}:${me.userId}`;
    return {
      iceServers: [
        ...(stun.length ? [{ urls: stun }] : []),
        ...(turn.length ? [{ urls: turn, username, credential: createHmac('sha1', this.env.TURN_SECRET).update(username).digest('base64') }] : []),
      ],
      ringSeconds: RING_SECONDS,
    };
  }

  async current(me: Principal): Promise<CallListDto> {
    const rows = await this.prisma.call.findMany({ where: { ...current, ...takesPart(me) }, include, orderBy: { startedAt: 'asc' } });
    const items = rows.filter((r) => !stale(r)).map((r) => toDto(me, r));
    return { items, total: items.length };
  }

  async get(me: Principal, id: string): Promise<CallDto> {
    const row = await this.prisma.call.findFirst({ where: { id, ...takesPart(me) }, include });
    if (!row) throw notFound('That call');
    return toDto(me, row);
  }

  async start(me: Principal, { channelId, video, seat }: StartCallDto): Promise<CallDto> {
    const channel = await this.prisma.channel.findFirst({
      where: { id: channelId, members: { some: { userId: me.userId } } },
      select: { kind: true, members: { where: { userId: { not: me.userId } }, select: { user: { select: { id: true, status: true, chatSetting: true } } } } },
    });
    if (!channel) throw notFound('That conversation');
    const other = channel.members[0]?.user;
    if (channel.kind !== 'DIRECT' || !other) throw conflict('TWO_PEOPLE', 'Calls are between two people. Open your conversation with one of them.');
    if (other.status !== 'ACTIVE') throw conflict('PERSON_UNAVAILABLE', 'That person no longer has an active account.');
    if (other.chatSetting?.quietUntil && other.chatSetting.quietUntil > new Date()) {
      throw conflict('QUIET', 'They do not want to be disturbed at the moment. Send a message instead.');
    }
    const id = await this.prisma.$transaction(async (tx) => {
      // Nobody can be put into two calls at the same moment.
      for (const person of [me.userId, other.id].sort()) await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${`call:${person}`}, 0))`;
      const open = await tx.call.findMany({ where: { ...current, OR: [me.userId, other.id].flatMap((p) => [{ callerId: p }, { calleeId: p }]) } });
      const busy = [];
      for (const c of open) {
        if (stale(c)) await this.finish(tx, c.id);
        else busy.push(c.callerId, c.calleeId);
      }
      if (busy.includes(me.userId)) throw conflict('IN_A_CALL', 'You are already in a call. End it first.');
      const online = await tx.liveConnection.count({ where: { userId: other.id, seenAt: { gt: new Date(Date.now() - GONE_AFTER) } } });
      const outcome: CallOutcome | null = busy.length ? 'BUSY' : online ? null : 'MISSED';
      const call = await tx.call.create({
        data: { channelId, callerId: me.userId, calleeId: other.id, video, callerSeat: seat, ...(outcome ? { state: 'ENDED', outcome, endedAt: new Date() } : {}) },
      });
      if (outcome) await this.tellMissed(tx, call);
      else await this.tell(tx, call);
      return call.id;
    });
    return this.get(me, id);
  }

  async answer(me: Principal, id: string, seat: string): Promise<CallDto> {
    await this.prisma.$transaction(async (tx) => {
      const call = await this.lock(tx, me, id);
      if (call.calleeId !== me.userId) throw conflict('NOT_YOURS', 'The other person answers this call.');
      // Asking again after a lost answer is harmless. Another window of theirs was first.
      if (call.state === 'ACTIVE' && call.calleeSeat === seat) return;
      if (call.state === 'ACTIVE') throw conflict('ANSWERED_ELSEWHERE', 'You answered this call in another window.');
      if (call.state === 'ENDED' || stale(call)) throw conflict('CALL_OVER', 'This call is over.');
      await tx.call.update({ where: { id }, data: { state: 'ACTIVE', outcome: 'ANSWERED', calleeSeat: seat, answeredAt: new Date(), callerSeenAt: new Date(), calleeSeenAt: new Date() } });
      await this.tell(tx, call);
    });
    return this.get(me, id);
  }

  async end(me: Principal, id: string): Promise<CallDto> {
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, me, id);
      await this.finish(tx, id, me.userId);
    });
    return this.get(me, id);
  }

  async here(me: Principal, id: string, seat: string): Promise<CallDto> {
    const at = new Date();
    await this.prisma.call.updateMany({ where: { id, ...current, callerId: me.userId, callerSeat: seat }, data: { callerSeenAt: at } });
    await this.prisma.call.updateMany({ where: { id, ...current, calleeId: me.userId, calleeSeat: seat }, data: { calleeSeenAt: at } });
    return this.get(me, id);
  }

  async signal(me: Principal, id: string, { seat, data }: SendSignalDto): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const call = await this.lock(tx, me, id);
      assertSeated(me, call, seat);
      await tx.callSignal.create({ data: { callId: id, fromId: me.userId, data } });
      await this.live.tell(tx, [me.userId === call.callerId ? call.calleeId : call.callerId], { type: 'signal', callId: id });
    });
  }

  async signals(me: Principal, id: string, { seat, after }: SignalQuery): Promise<SignalListDto> {
    const call = await this.prisma.call.findFirst({ where: { id, ...takesPart(me) } });
    if (!call) throw notFound('That call');
    assertSeated(me, call, seat);
    const items = await this.prisma.callSignal.findMany({ where: { callId: id, id: { gt: after }, fromId: { not: me.userId } }, orderBy: { id: 'asc' }, take: 200, select: { id: true, data: true } });
    return { items, total: items.length };
  }

  /** Ends calls whose browsers are gone, and forgets old ones. Safe on several servers at once. */
  async sweep(now = Date.now()): Promise<void> {
    for (const call of await this.prisma.call.findMany({ where: current })) {
      if (!stale(call, now)) continue;
      await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM "Call" WHERE "id" = ${call.id}::uuid FOR UPDATE`;
        const again = await tx.call.findUnique({ where: { id: call.id } });
        if (again && stale(again, now)) await this.finish(tx, call.id);
      });
    }
    await this.prisma.call.deleteMany({ where: { endedAt: { lt: new Date(now - KEEP) } } });
  }

  private async lock(tx: Tx, me: Principal, id: string) {
    await tx.$queryRaw`SELECT 1 FROM "Call" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const call = await tx.call.findFirst({ where: { id, ...takesPart(me) } });
    if (!call) throw notFound('That call');
    return call;
  }

  /** Ends it once, whoever asks and however often. Nobody is `by` when it ran out. */
  private async finish(tx: Tx, id: string, by?: string) {
    const call = await tx.call.findUniqueOrThrow({ where: { id } });
    if (call.state === 'ENDED') return;
    const rang = Date.now() - call.startedAt.getTime() >= (RING_SECONDS - 5) * 1000;
    const outcome: CallOutcome = call.state === 'ACTIVE' ? 'ANSWERED' : by === call.calleeId ? 'DECLINED' : by && !rang ? 'CANCELLED' : 'MISSED';
    await tx.call.update({ where: { id }, data: { state: 'ENDED', outcome, endedAt: new Date() } });
    // The introductions say where each browser can be reached, so they do not stay.
    await tx.callSignal.deleteMany({ where: { callId: id } });
    if (outcome === 'CANCELLED' || outcome === 'MISSED') await this.tellMissed(tx, call);
    await this.tell(tx, call);
  }

  private tell(tx: Tx, call: { id: string; callerId: string; calleeId: string }) {
    return this.live.tell(tx, [call.callerId, call.calleeId], { type: 'call', callId: call.id });
  }

  private tellMissed(tx: Tx, call: { id: string; channelId: string; callerId: string; calleeId: string; video: boolean }) {
    return this.notifier.tell(tx, [call.calleeId], {
      topic: 'CALLS',
      by: call.callerId,
      title: (who) => `You missed a call from ${who}`,
      detail: call.video ? 'Video call' : 'Audio call',
      link: `/chat/${call.channelId}`,
      key: `call:${call.id}`,
    });
  }
}

const takesPart = (me: Principal) => ({ OR: [{ callerId: me.userId }, { calleeId: me.userId }] });

function assertSeated(me: Principal, call: Pick<Row, 'state' | 'callerId' | 'callerSeat' | 'calleeSeat'>, seat: string) {
  if (call.state !== 'ACTIVE') throw conflict('CALL_OVER', 'This call is not under way.');
  if ((me.userId === call.callerId ? call.callerSeat : call.calleeSeat) !== seat) throw conflict('ANSWERED_ELSEWHERE', 'This call is open in another window.');
}

/** Rang for too long, or one of the browsers has stopped saying that it is there. */
function stale(c: { state: string; startedAt: Date; callerSeenAt: Date; calleeSeenAt: Date | null }, now = Date.now()) {
  if (c.state === 'RINGING') return now - c.startedAt.getTime() > RING_LIMIT;
  return now - Math.min(c.callerSeenAt.getTime(), c.calleeSeenAt?.getTime() ?? now) > SILENT_LIMIT;
}

function toDto(me: Principal, c: Row): CallDto {
  const mine = c.callerId === me.userId;
  return {
    id: c.id,
    channelId: c.channelId,
    video: c.video,
    state: c.state,
    outcome: c.outcome,
    person: toPersonRef(mine ? c.callee : c.caller)!,
    mine,
    seat: mine ? c.callerSeat : c.calleeSeat,
    startedAt: c.startedAt,
    answeredAt: c.answeredAt,
  };
}
