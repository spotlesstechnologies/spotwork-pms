import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import type { Principal } from '../access/decorators.js';
import { channelInclude, channelRights } from '../chat/channel-access.js';
import { conflict, forbidden, notFound } from '../common/errors.js';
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
/** Everyone sends to everyone, so each one more costs all the others. */
export const MOST_PEOPLE = 8;
/** Only what is needed to tell how a call ended. No history of who called whom is kept. */
const KEEP = 24 * 3_600_000;
const EVERY = 15_000;
const RELAY_HOURS = 12;

const include = {
  caller: personRefSelect,
  people: { include: { user: personRefSelect } },
  channel: { select: { kind: true, name: true, members: { select: { user: personRefSelect } } } },
} satisfies Prisma.CallInclude;
type Row = Prisma.CallGetPayload<{ include: typeof include }>;
type Bare = Prisma.CallGetPayload<{ include: { people: true } }>;
const current = { state: { not: 'ENDED' as const } };

/**
 * Sound and pictures go straight from browser to browser, encrypted. This
 * only rings, keeps the state all agree on, and carries their introductions.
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
      mostPeople: MOST_PEOPLE,
    };
  }

  async current(me: Principal): Promise<CallListDto> {
    const rows = await this.prisma.call.findMany({ where: { ...current, ...open(me) }, include, orderBy: { startedAt: 'asc' } });
    const items = rows.map((r) => toDto(me, r));
    return { items, total: items.length };
  }

  async get(me: Principal, id: string): Promise<CallDto> {
    const row = await this.prisma.call.findFirst({ where: { id, ...open(me) }, include });
    if (!row) throw notFound('That call');
    return toDto(me, row);
  }

  /** In a group, whoever calls while the others are already talking joins them. */
  async start(me: Principal, { channelId, video, seat }: StartCallDto): Promise<CallDto> {
    const channel = await this.prisma.channel.findFirst({ where: { id: channelId, members: { some: { userId: me.userId } } }, include: channelInclude(me) });
    if (!channel) throw notFound('That conversation');
    if (channel.archivedAt) throw conflict('CHANNEL_ARCHIVED', 'This channel is archived.');
    const group = channel.kind !== 'DIRECT';
    const id = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Channel" WHERE "id" = ${channelId}::uuid FOR NO KEY UPDATE`;
      const going = group ? await tx.call.findFirst({ where: { ...current, channelId }, include: { people: true } }) : null;
      if (going?.people.some((p) => p.place === 'IN' && !silent(p))) {
        await this.join(tx, me, going.id, seat);
        return going.id;
      }
      if (!channelRights(me, channel).canPost) throw forbidden('Only the managers of this channel call everyone in it.', 'ANNOUNCEMENTS_ONLY');
      const others = await tx.user.findMany({
        where: { id: { not: me.userId }, status: 'ACTIVE', channelMembers: { some: { channelId } } },
        select: { id: true, chatSetting: true, liveConnections: { where: { seenAt: { gt: new Date(Date.now() - GONE_AFTER) } }, select: { id: true }, take: 1 } },
      });
      if (!others.length) throw group ? conflict('NOBODY_HERE', 'There is nobody else here to call.') : conflict('PERSON_UNAVAILABLE', 'That person no longer has an active account.');
      const quiet = (o: (typeof others)[number]) => Boolean(o.chatSetting?.quietUntil && o.chatSetting.quietUntil > new Date());
      if (!group && quiet(others[0]!)) throw conflict('QUIET', 'They do not want to be disturbed at the moment. Send a message instead.');

      const busy = await this.busy(tx, [me.userId, ...others.map((o) => o.id)]);
      if (busy.has(me.userId)) throw conflict('IN_A_CALL', 'You are already in a call. End it first.');
      const rings = others.filter((o) => o.liveConnections.length && !busy.has(o.id) && !quiet(o)).map((o) => o.id);
      const call = await tx.call.create({
        data: {
          channelId,
          callerId: me.userId,
          group,
          video,
          people: {
            create: [
              { userId: me.userId, place: 'IN', seat, seenAt: new Date() },
              ...others.map((o) => ({ userId: o.id, place: rings.includes(o.id) ? ('RINGING' as const) : ('MISSED' as const) })),
            ],
          },
        },
        include: { people: true },
      });
      await this.tellMissed(tx, call, others.map((o) => o.id).filter((p) => !rings.includes(p)));
      if (rings.length) await this.tell(tx, call);
      else await this.finish(tx, call, !group && busy.size ? 'BUSY' : 'MISSED');
      return call.id;
    });
    return this.get(me, id);
  }

  async answer(me: Principal, id: string, seat: string): Promise<CallDto> {
    await this.prisma.$transaction((tx) => this.join(tx, me, id, seat));
    return this.get(me, id);
  }

  /** Leaves, declines, or stops ringing. A group goes on without them. */
  async end(me: Principal, id: string): Promise<CallDto> {
    await this.prisma.$transaction(async (tx) => {
      const call = await this.lock(tx, me, id);
      const mine = call.people.find((p) => p.userId === me.userId);
      if (call.state === 'ENDED' || !mine || (mine.place !== 'IN' && mine.place !== 'RINGING')) return;
      await this.putOut(tx, call, mine, mine.place === 'IN' ? 'LEFT' : 'DECLINED');
      await this.settle(tx, call, me.userId);
    });
    return this.get(me, id);
  }

  async here(me: Principal, id: string, seat: string): Promise<CallDto> {
    await this.prisma.callPerson.updateMany({ where: { callId: id, userId: me.userId, seat, place: 'IN', call: { ...current, ...open(me) } }, data: { seenAt: new Date() } });
    return this.get(me, id);
  }

  async signal(me: Principal, id: string, { seat, to, data }: SendSignalDto): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const call = await this.lock(tx, me, id);
      assertSeated(me, call, seat);
      const other = call.people.find((p) => p.seat === to && p.place === 'IN' && p.userId !== me.userId);
      if (!other) throw conflict('NOT_IN_CALL', 'That person is not in the call.');
      await tx.callSignal.create({ data: { callId: id, fromSeat: seat, toSeat: to, data } });
      await this.live.tell(tx, [other.userId], { type: 'signal', callId: id });
    });
  }

  async signals(me: Principal, id: string, { seat, after }: SignalQuery): Promise<SignalListDto> {
    const call = await this.prisma.call.findFirst({ where: { id, ...open(me) }, include: { people: true } });
    if (!call) throw notFound('That call');
    assertSeated(me, call, seat);
    const rows = await this.prisma.callSignal.findMany({ where: { callId: id, toSeat: seat, id: { gt: after } }, orderBy: { id: 'asc' }, take: 200 });
    const items = rows.map((r) => ({ id: r.id, from: r.fromSeat, data: r.data }));
    return { items, total: items.length };
  }

  /** Puts out whoever is gone, ends calls nobody is left in, and forgets old ones. Safe on several servers at once. */
  async sweep(now = Date.now()): Promise<void> {
    for (const { id } of await this.prisma.call.findMany({ where: current, select: { id: true } })) {
      await this.prisma.$transaction(async (tx) => {
        const call = await this.fresh(tx, id);
        if (call && call.state !== 'ENDED') await this.settle(tx, call, undefined, now);
      });
    }
    await this.prisma.call.deleteMany({ where: { endedAt: { lt: new Date(now - KEEP) } } });
  }

  private async join(tx: Tx, me: Principal, id: string, seat: string) {
    await this.lockPeople(tx, [me.userId]);
    const call = await this.lock(tx, me, id);
    if (call.state !== 'ENDED') await this.settle(tx, call);
    if (call.state === 'ENDED') throw conflict('CALL_OVER', 'This call is over.');
    const mine = call.people.find((p) => p.userId === me.userId);
    if (mine?.place === 'IN' && call.state === 'RINGING' && !call.group) throw conflict('NOT_YOURS', 'The other person answers this call.');
    // Asking again after a lost answer is harmless. Another window of theirs was first.
    if (mine?.place === 'IN' && mine.seat === seat) return;
    if (mine?.place === 'IN') throw conflict('ANSWERED_ELSEWHERE', 'You are in this call in another window.');
    if (!call.group && mine?.place !== 'RINGING') throw conflict('CALL_OVER', 'This call is over.');
    if (call.people.filter((p) => p.place === 'IN').length >= MOST_PEOPLE) throw conflict('CALL_FULL', `The call is full. ${MOST_PEOPLE} people can be in it at once.`);
    if (await tx.callPerson.count({ where: { userId: me.userId, place: 'IN', seenAt: { gt: new Date(Date.now() - SILENT_LIMIT) }, call: { ...current, id: { not: id } } } })) {
      throw conflict('IN_A_CALL', 'You are already in a call. End it first.');
    }
    const place = { place: 'IN' as const, seat, seenAt: new Date() };
    await tx.callPerson.upsert({ where: { callId_userId: { callId: id, userId: me.userId } }, create: { callId: id, userId: me.userId, ...place }, update: place });
    await tx.call.update({ where: { id }, data: { state: 'ACTIVE', answeredAt: call.answeredAt ?? new Date() } });
    await this.tell(tx, call, [me.userId]);
  }

  /** So that nobody can be put into two calls at the same moment. Always in the same order. */
  private async lockPeople(tx: Tx, people: string[]) {
    for (const person of [...people].sort()) await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${`call:${person}`}, 0))`;
  }

  /** Who of these is in a call, or being called. */
  private async busy(tx: Tx, people: string[]): Promise<Set<string>> {
    await this.lockPeople(tx, people);
    const theirs = { userId: { in: people }, place: { in: ['IN' as const, 'RINGING' as const] } };
    for (const { id } of await tx.call.findMany({ where: { ...current, people: { some: theirs } }, select: { id: true } })) {
      const call = await this.fresh(tx, id);
      if (call && call.state !== 'ENDED') await this.settle(tx, call);
    }
    return new Set((await tx.callPerson.findMany({ where: { ...theirs, call: current }, select: { userId: true } })).map((p) => p.userId));
  }

  private async lock(tx: Tx, me: Principal, id: string): Promise<Bare> {
    const call = await this.fresh(tx, id, open(me));
    if (!call) throw notFound('That call');
    return call;
  }

  /** Nobody else changes it until this is done. */
  private async fresh(tx: Tx, id: string, where: Prisma.CallWhereInput = {}): Promise<Bare | null> {
    await tx.$queryRaw`SELECT 1 FROM "Call" WHERE "id" = ${id}::uuid FOR UPDATE`;
    return tx.call.findFirst({ where: { AND: [{ id }, where] }, include: { people: true } });
  }

  private async putOut(tx: Tx, call: Bare, p: Bare['people'][number], place: 'LEFT' | 'DECLINED' | 'MISSED') {
    await tx.callPerson.update({ where: { callId_userId: { callId: call.id, userId: p.userId } }, data: { place, seat: null } });
    // The introductions say where a browser can be reached, so they do not stay.
    if (p.seat) await tx.callSignal.deleteMany({ where: { OR: [{ fromSeat: p.seat }, { toSeat: p.seat }] } });
    p.place = place;
  }

  /** Puts out whoever is gone or did not answer, and ends the call when it has come to one person. `by` just left or declined. */
  private async settle(tx: Tx, call: Bare, by?: string, now = Date.now()) {
    let changed = by !== undefined;
    const rangOut = now - call.startedAt.getTime() > RING_LIMIT;
    const late: string[] = [];
    for (const p of call.people) {
      if (p.place === 'IN' && silent(p, now)) await this.putOut(tx, call, p, 'LEFT');
      else if (p.place === 'RINGING' && rangOut) {
        await this.putOut(tx, call, p, 'MISSED');
        late.push(p.userId);
      } else continue;
      changed = true;
    }
    const count = (place: string) => call.people.filter((p) => p.place === place).length;
    const over = count('IN') === 0 || (count('IN') === 1 && count('RINGING') === 0);
    if (over) {
      const rang = now - call.startedAt.getTime() >= (RING_SECONDS - 5) * 1000;
      const outcome: CallOutcome = call.answeredAt ? 'ANSWERED' : call.people.some((p) => p.place === 'DECLINED') ? 'DECLINED' : by && !rang ? 'CANCELLED' : 'MISSED';
      for (const p of call.people) if (p.place === 'RINGING') late.push(p.userId);
      await this.tellMissed(tx, call, late);
      await this.finish(tx, call, outcome);
    } else {
      await this.tellMissed(tx, call, late);
      if (changed) await this.tell(tx, call);
    }
  }

  private async finish(tx: Tx, call: Bare, outcome: CallOutcome) {
    await tx.callPerson.updateMany({ where: { callId: call.id, place: 'RINGING' }, data: { place: 'MISSED' } });
    await tx.callPerson.updateMany({ where: { callId: call.id, place: 'IN' }, data: { place: 'LEFT', seat: null } });
    await tx.callSignal.deleteMany({ where: { callId: call.id } });
    await tx.call.update({ where: { id: call.id }, data: { state: 'ENDED', outcome, endedAt: new Date() } });
    call.state = 'ENDED';
    await this.tell(tx, call);
  }

  private tell(tx: Tx, call: Bare, also: string[] = []) {
    return this.live.tell(tx, [...call.people.map((p) => p.userId), ...also], { type: 'call', callId: call.id });
  }

  private async tellMissed(tx: Tx, call: { id: string; channelId: string; callerId: string; video: boolean; group: boolean }, people: string[]) {
    if (!people.length) return;
    const { name } = await tx.channel.findUniqueOrThrow({ where: { id: call.channelId }, select: { name: true } });
    await this.notifier.tell(tx, people, {
      topic: 'CALLS',
      by: call.callerId,
      title: (who) => (call.group ? `You missed a group call from ${who}${name ? ` in ${name}` : ''}` : `You missed a call from ${who}`),
      detail: call.video ? 'Video call' : 'Audio call',
      link: `/chat/${call.channelId}`,
      key: `call:${call.id}`,
    });
  }
}

/** Whoever is in the conversation, also when they came to it after the call began. */
const open = (me: Principal) => ({ channel: { members: { some: { userId: me.userId } } } }) satisfies Prisma.CallWhereInput;

function assertSeated(me: Principal, call: Bare, seat: string) {
  const mine = call.people.find((p) => p.userId === me.userId);
  if (call.state !== 'ACTIVE' || mine?.place !== 'IN') throw conflict('CALL_OVER', 'This call is not under way.');
  if (mine.seat !== seat) throw conflict('ANSWERED_ELSEWHERE', 'This call is open in another window.');
}

/** Their browser has stopped saying that it is there. */
const silent = (p: { seenAt: Date | null }, now = Date.now()) => now - (p.seenAt?.getTime() ?? 0) > SILENT_LIMIT;

function toDto(me: Principal, c: Row): CallDto {
  const mine = c.callerId === me.userId;
  const own = c.people.find((p) => p.userId === me.userId);
  const others = c.people.filter((p) => p.userId !== me.userId);
  const names = c.channel.members.filter((m) => m.user.id !== me.userId).flatMap((m) => toPersonRef(m.user)?.firstName ?? []);
  const person = toPersonRef(!c.group && mine ? (others[0]?.user ?? c.caller) : c.caller)!;
  return {
    id: c.id,
    channelId: c.channelId,
    name: !c.group ? `${person.firstName} ${person.lastName}` : c.channel.name || `${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}`,
    group: c.group,
    video: c.video,
    state: c.state,
    outcome: c.outcome,
    person,
    people: others.flatMap((p) => (p.place === 'IN' && p.seat ? [{ ...toPersonRef(p.user)!, seat: p.seat }] : [])),
    ringing: others.filter((p) => p.place === 'RINGING').length,
    mine,
    place: own?.place ?? null,
    seat: own?.seat ?? null,
    startedAt: c.startedAt,
    answeredAt: c.answeredAt,
  };
}
