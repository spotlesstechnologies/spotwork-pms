import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { AccessService } from '../access/access.service.js';
import { addDays, DAY, dayOf, endOf, isWorkingDay, minuteOfDay, today } from '../common/company-day.js';
import { ENV, type Env } from '../config/env.js';
import { linkTo, readersFor, withoutReader } from '../hr-cases/hr-case-access.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { openTask } from '../projects/workflow.js';
import { expected } from '../reports/report-access.js';
import { holidaysIn } from '../workforce/work-days.js';
import { type Notice, NotifierService } from './notifier.service.js';

const EVERY = 10 * 60_000;
/** Lagos time. */
const MORNING = 8 * 60;
const MISSING_REPORTS = 9 * 60;
const REPORT_DUE = 16 * 60 + 30;
/** After an outage, or when this is first installed, older things are not brought up again. */
const LOOK_BACK = 7;
const ESCALATE_AFTER = 3;
const UNANSWERED = 3;

interface Reminder extends Notice {
  key: string;
  to: (string | null)[];
}

/** What nobody did anything to cause: a date came closer, or went by. Each is told once, however many servers run this. */
@Injectable()
export class RemindersService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('Reminders');
  private timer?: NodeJS.Timeout;

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly notifier: NotifierService,
    private readonly access: AccessService,
  ) {}

  onApplicationBootstrap() {
    // Tests call `run` themselves.
    if (this.env.NODE_ENV === 'test') return;
    const check = () => void this.run().catch((error: unknown) => this.logger.error(error));
    this.timer = setInterval(check, EVERY).unref();
    setTimeout(check, 10_000).unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async run(): Promise<void> {
    const day = today();
    const minute = minuteOfDay();
    if (minute >= MORNING) await this.send([...(await this.deadlines(day)), ...(await this.staffSteps(day)), ...(await this.lostReaders())]);
    if (!isWorkingDay(day) || (await this.isHoliday(day))) return;
    if (minute >= MORNING) await this.waitingRequests(day);
    if (minute >= MISSING_REPORTS) await this.send(await this.missingReports(day));
    if (minute >= REPORT_DUE) await this.send(await this.reportsDue(day));
  }

  private async send(reminders: Reminder[]) {
    const done = await this.prisma.notification.findMany({ where: { key: { in: reminders.map((r) => r.key) } }, distinct: ['key'], select: { key: true } });
    const told = new Set(done.map((d) => d.key));
    for (const { to, ...notice } of reminders) {
      if (!told.has(notice.key)) await this.prisma.$transaction((tx) => this.notifier.tell(tx, to, notice));
    }
  }

  private async deadlines(day: Date): Promise<Reminder[]> {
    const tasks = await this.prisma.task.findMany({
      where: {
        ...openTask,
        project: { archivedAt: null, status: { in: ['PLANNING', 'ACTIVE'] } },
        dueDate: { gte: addDays(day, -LOOK_BACK), lte: addDays(day, 1), not: day },
      },
      select: { id: true, number: true, title: true, dueDate: true, assignees: { select: { userId: true } }, project: { select: { key: true, ownerId: true } } },
    });
    return tasks.flatMap(({ id, number, title, dueDate, assignees, project }) => {
      const due = dueDate!;
      const ref = `${project.key}-${number}`;
      const to = assignees.map((a) => a.userId);
      const rest = { topic: 'DEADLINES' as const, detail: title, link: `/tasks/${ref}` };
      const key = `${id}:${dayKey(due)}`;
      if (due > day) return [{ ...rest, to, key: `due:${key}`, title: `${ref} is due tomorrow` }];
      const reminders: Reminder[] = [{ ...rest, to, key: `overdue:${key}`, title: `${ref} was due on ${formatDay(due)}` }];
      // Someone doing the work themselves has just been told.
      if (due <= addDays(day, -ESCALATE_AFTER) && !to.includes(project.ownerId)) {
        reminders.push({ ...rest, to: [project.ownerId], key: `late:${key}`, title: `${ref} in your project has been late since ${formatDay(due)}` });
      }
      return reminders;
    });
  }

  /** Steps for someone who joins or leaves: on their day, and once more when it went by. */
  private async staffSteps(day: Date): Promise<Reminder[]> {
    const rows = await this.prisma.staffStep.findMany({
      where: { doneAt: null, checklist: { closedAt: null }, dueDate: { gte: addDays(day, -LOOK_BACK), lte: day } },
      select: { id: true, title: true, dueDate: true, assigneeId: true },
    });
    return rows.map((s) => {
      const late = s.dueDate < day;
      return { topic: 'DEADLINES', to: [s.assigneeId], key: `step:${late ? 'late' : 'due'}:${s.id}:${dayKey(s.dueDate)}`, title: late ? `“${s.title}” was due on ${formatDay(s.dueDate)}` : `“${s.title}” is due today`, link: '/checklists' };
    });
  }

  /** What someone raised with one person in HR who cannot read it any more. They choose again; if their account is closed, the rest of HR is told. */
  private async lostReaders(): Promise<Reminder[]> {
    const lost = await withoutReader(this.prisma, this.access, { raisedByThem: true, closedAt: null });
    // Someone whose older messages are hidden is told once they can read them again.
    const hidden = ({ about, createdAt }: (typeof lost)[number]) => about.status !== 'DEACTIVATED' && about.hrHiddenSince !== null && createdAt <= about.hrHiddenSince;
    return Promise.all(
      lost.filter((c) => !hidden(c)).map(async (c): Promise<Reminder> => {
        const gone = c.about.status === 'DEACTIVATED';
        return {
          topic: 'APPROVALS',
          to: gone ? (await readersFor(this.prisma, this.access, c.aboutId)).map((p) => p.id) : [c.aboutId],
          key: `hr-reader:${c.id}:${c.handlers.map((h) => h.user.id).join()}${gone ? ':gone' : ''}`,
          title: gone ? `HR case #${c.number} needs someone to handle it` : 'Choose who in HR should read what you wrote',
          link: linkTo(c.id),
        };
      }),
    );
  }

  /** Once for each approver a request waits for. */
  async waitingRequests(day: Date): Promise<void> {
    const rows = await this.prisma.workRequest.findMany({
      where: { status: 'PENDING', waitingSince: { lt: endOf(addDays(day, -UNANSWERED)) } },
      select: { id: true, number: true, approverId: true, waitingSince: true },
    });
    await this.send(rows.map((r) => ({
      topic: 'APPROVALS',
      to: [r.approverId],
      key: `request:${r.id}:${r.waitingSince.getTime()}`,
      title: `Request #${r.number} has waited ${Math.round((day.getTime() - dayOf(r.waitingSince).getTime()) / DAY)} days for you`,
      link: `/requests/${r.id}`,
    })));
  }

  private async isHoliday(day: Date) {
    return (await holidaysIn(this.prisma, day, day)).size > 0;
  }

  private async reportsDue(day: Date): Promise<Reminder[]> {
    const people = await this.prisma.user.findMany({ where: { AND: [expected(day, false), { dailyReports: { none: { date: day } } }] }, select: { id: true } });
    return [{ topic: 'REPORTS', to: people.map((p) => p.id), key: `report:${dayKey(day)}`, title: 'Your daily report is due', detail: formatDay(day), link: '/reports' }];
  }

  /** Tells managers in the morning who sent nothing on the working day before. */
  private async missingReports(day: Date): Promise<Reminder[]> {
    let before = addDays(day, -1);
    while (!isWorkingDay(before) || (await this.isHoliday(before))) before = addDays(before, -1);
    const people = await this.prisma.user.findMany({
      where: { AND: [expected(before, false), { dailyReports: { none: { date: before } } }] },
      select: { profile: { select: { managerId: true } } },
    });
    const byManager = new Map<string, number>();
    for (const { profile } of people) byManager.set(profile!.managerId!, (byManager.get(profile!.managerId!) ?? 0) + 1);
    return [...byManager].map(([managerId, n]) => ({
      topic: 'REPORTS',
      to: [managerId],
      key: `missing:${dayKey(before)}:${managerId}`,
      title: `${n === 1 ? '1 daily report is' : `${n} daily reports are`} missing for ${formatDay(before)}`,
      link: `/reports?view=team&date=${dayKey(before)}&state=MISSING`,
    }));
  }
}

const dayKey = (day: Date) => day.toISOString().slice(0, 10);
const formatDay = (day: Date) => new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(day);
