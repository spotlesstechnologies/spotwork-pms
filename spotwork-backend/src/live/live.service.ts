import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { Server as HttpServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { Server, type Socket } from 'socket.io';
import { TokenService } from '../access/token.service.js';
import { ENV, type Env } from '../config/env.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import type { LiveEvent } from './live.dto.js';

const TOPIC = 'spotwork_live';
/** How often a connection proves it is still there, and is checked against its session. */
const BEAT = 25_000;
/** Without a beat for this long, a connection is taken to be gone. */
export const GONE_AFTER = 70_000;

type Envelope =
  /** People to tell. */
  | { to: string[]; event: LiveEvent }
  /** Everyone in a room, except the connection it came from. */
  | { room: string; event: LiveEvent; except?: string }
  | { enter: string; connection: string }
  | { close: string }
  | { session: string };

/**
 * Tells open browsers that something changed. Events carry ids only: the browser
 * then asks the API, which checks again what the person may see.
 *
 * Messages between API instances travel through PostgreSQL. A notice sent inside a
 * transaction leaves when it commits, and never if it is rolled back.
 */
@Injectable()
export class LiveService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('Live');
  private readonly instance = randomUUID();
  private io?: Server;
  private listener?: pg.Client;
  private timer?: NodeJS.Timeout;
  private closing = false;

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly host: HttpAdapterHost,
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
  ) {}

  /** Pass the transaction making the change. */
  async tell(tx: Tx, people: Iterable<string>, event: LiveEvent): Promise<void> {
    const all = [...new Set(people)];
    // PostgreSQL refuses notices over 8000 bytes, and an id takes 39.
    for (let i = 0; i < all.length; i += 150) {
      const envelope: Envelope = { to: all.slice(i, i + 150), event };
      await tx.$executeRaw`SELECT pg_notify(${TOPIC}, ${JSON.stringify(envelope)})`;
    }
  }

  /** Rooms are what a browser has open. Whether it may is for the caller to check first. */
  async enterRoom(tx: Tx, room: string, connection: string): Promise<void> {
    await this.send(tx, { enter: room, connection });
  }
  async tellRoom(tx: Tx, room: string, event: LiveEvent): Promise<void> {
    await this.send(tx, { room, event });
  }
  /** Sends everyone out, because some may no longer be there. Those who still may come back by themselves. */
  async closeRoom(tx: Tx, room: string): Promise<void> {
    await this.send(tx, { close: room });
  }
  private async send(tx: Tx, envelope: Envelope) {
    await tx.$executeRaw`SELECT pg_notify(${TOPIC}, ${JSON.stringify(envelope)})`;
  }

  async onApplicationBootstrap() {
    const server = this.host.httpAdapter.getHttpServer() as HttpServer;
    this.io = new Server(server, {
      path: '/api/v1/live',
      serveClient: false,
      cors: { origin: [this.env.WORKSPACE_URL, this.env.ADMIN_URL] },
      maxHttpBufferSize: 10_000,
    });
    this.io.use((socket, next) => {
      this.admit(socket).then(() => next(), () => next(new Error('UNAUTHENTICATED')));
    });
    this.io.on('connection', (socket) => this.welcome(socket));
    this.timer = setInterval(() => void this.beat().catch((e: unknown) => this.logger.warn(e)), BEAT);
    this.timer.unref();
    await this.listen();
  }

  async onModuleDestroy() {
    this.closing = true;
    clearInterval(this.timer);
    await this.prisma.liveConnection.deleteMany({ where: { instance: this.instance } }).catch(() => undefined);
    await this.listener?.end().catch(() => undefined);
    // The HTTP server is shared with the API, which closes it itself.
    this.io?.disconnectSockets(true);
    this.io?.engine.close();
  }

  /** The same test as for any request: a valid token whose session is still live. */
  private async admit(socket: Socket) {
    const token: unknown = socket.handshake.auth.token;
    const claims = typeof token === 'string' ? await this.tokens.verifyAccess(token) : null;
    const session = claims && (await this.prisma.session.findFirst({ where: live(claims.sid), select: { id: true, userId: true } }));
    if (!session) throw new Error('No live session');
    Object.assign(socket.data as object, { userId: session.userId, sessionId: session.id });
    await socket.join([`user:${session.userId}`, `session:${session.id}`]);
    await this.prisma.liveConnection.create({ data: { id: socket.id, instance: this.instance, userId: session.userId } });
  }

  private welcome(socket: Socket) {
    const { userId } = socket.data as { userId: string };
    let last = 0;
    socket.on('typing', (channelId: unknown) => {
      if (typeof channelId !== 'string' || !/^[0-9a-f-]{36}$/.test(channelId) || Date.now() - last < 2_000) return;
      last = Date.now();
      void this.typing(userId, channelId).catch((e: unknown) => this.logger.warn(e));
    });
    let moved = 0;
    socket.on('pointer', (boardId: unknown, x: unknown, y: unknown) => {
      const room = `board:${String(boardId)}`;
      const far = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 1e6;
      // Only from a room that the API let it into.
      if (!socket.rooms.has(room) || !far(x) || !far(y) || Date.now() - moved < 80) return;
      moved = Date.now();
      const event: LiveEvent = { type: 'pointer', boardId: boardId as string, userId, x: Math.round(x), y: Math.round(y) };
      void this.send(this.prisma, { room, event, except: socket.id }).catch((e: unknown) => this.logger.warn(e));
    });
    socket.on('leave', (boardId: unknown) => void socket.leave(`board:${String(boardId)}`));
    socket.on('disconnect', () => {
      if (!this.closing) void this.prisma.liveConnection.deleteMany({ where: { id: socket.id } }).catch(() => undefined);
    });
  }

  private async typing(userId: string, channelId: string) {
    const members = await this.prisma.channelMember.findMany({ where: { channelId, channel: { archivedAt: null } }, select: { userId: true } });
    if (!members.some((m) => m.userId === userId)) return;
    await this.tell(this.prisma, members.map((m) => m.userId).filter((id) => id !== userId), { type: 'typing', channelId, userId });
  }

  /** Ends connections whose session is over, notes the others, and forgets those of instances that died. */
  private async beat() {
    const sockets = [...(this.io?.sockets.sockets.values() ?? [])];
    const ids = [...new Set(sockets.map((s) => (s.data as { sessionId: string }).sessionId))];
    const alive = new Set((await this.prisma.session.findMany({ where: { ...live(), id: { in: ids } }, select: { id: true } })).map((s) => s.id));
    for (const s of sockets) if (!alive.has((s.data as { sessionId: string }).sessionId)) s.disconnect(true);
    await this.prisma.liveConnection.updateMany({ where: { instance: this.instance }, data: { seenAt: new Date() } });
    await this.prisma.liveConnection.deleteMany({ where: { seenAt: { lt: new Date(Date.now() - GONE_AFTER) } } });
  }

  private async listen(): Promise<void> {
    const client = new pg.Client({ connectionString: this.env.DATABASE_URL });
    const again = (error: unknown) => {
      if (this.closing || this.listener !== client) return;
      this.listener = undefined;
      this.logger.warn(error);
      // Notices sent meanwhile are lost, so browsers are told to ask for everything again.
      setTimeout(() => void this.listen().then(() => this.io?.emit('event', { type: 'refresh' } satisfies LiveEvent)), 2_000).unref();
    };
    this.listener = client;
    client.on('error', again);
    client.on('end', () => again('The connection for live updates closed.'));
    client.on('notification', ({ payload }) => this.deliver(payload ?? ''));
    try {
      await client.connect();
      await client.query(`LISTEN ${TOPIC}`);
    } catch (error) {
      again(error);
    }
  }

  private deliver(payload: string) {
    const message = JSON.parse(payload) as Envelope;
    // Sent by a database trigger the moment a session is revoked.
    if ('session' in message) this.io?.in(`session:${message.session}`).disconnectSockets(true);
    else if ('enter' in message) this.io?.in(message.connection).socketsJoin(message.enter);
    else if ('close' in message) {
      this.io?.to(message.close).emit('event', { type: 'whiteboardClosed', boardId: message.close.slice('board:'.length) } satisfies LiveEvent);
      this.io?.in(message.close).socketsLeave(message.close);
    } else if ('room' in message) {
      const room = this.io?.to(message.room);
      (message.except ? room?.except(message.except) : room)?.emit('event', message.event);
    } else this.io?.to(message.to.map((id) => `user:${id}`)).emit('event', message.event);
  }
}

const live = (id?: string) => ({ id, revokedAt: null, expiresAt: { gt: new Date() }, user: { status: 'ACTIVE' as const } });
