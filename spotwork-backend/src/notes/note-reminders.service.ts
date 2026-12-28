import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';
import { NotifierService } from '../notifications/notifier.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const EVERY = 60_000;

/** Reminds people of their own notes. Once for each reminder, however many servers run this. */
@Injectable()
export class NoteRemindersService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('NoteReminders');
  private timer?: NodeJS.Timeout;

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly notifier: NotifierService,
  ) {}

  onApplicationBootstrap() {
    // Tests call `run` themselves.
    if (this.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.run().catch((e: unknown) => this.logger.error(e)), EVERY).unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async run(now = new Date()): Promise<number> {
    const due = await this.prisma.note.findMany({ where: { deletedAt: null, remindedAt: null, remindAt: { lte: now } }, select: { id: true, ownerId: true }, take: 500 });
    let told = 0;
    for (const { id, ownerId } of due) {
      await this.prisma.$transaction(async (tx) => {
        // Whichever server is first tells them.
        const { count } = await tx.note.updateMany({ where: { id, remindedAt: null, remindAt: { lte: now } }, data: { remindedAt: now } });
        if (!count) return;
        // An email leaves SpotWork, so it does not carry what the note is called.
        await this.notifier.tell(tx, [ownerId], { topic: 'DEADLINES', title: 'You asked to be reminded of a note', link: `/notes/${id}` });
        told++;
      });
    }
    return told;
  }
}
