import { Inject, Injectable, Logger } from '@nestjs/common';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import nodemailer from 'nodemailer';
import { ENV, type Env } from '../config/env.js';

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

export const LOCAL_MAIL_DIR = join('.local', 'mail');

/**
 * Sends over SMTP. Without SMTP_URL (development and tests only; production
 * refuses to start) messages are written to a local folder instead. Message
 * bodies carry one-time links, so they are never logged.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transport;

  constructor(@Inject(ENV) private readonly env: Env) {
    this.transport = env.SMTP_URL ? nodemailer.createTransport(env.SMTP_URL) : null;
  }

  /** Returns whether the message was handed over; callers decide what to tell the user. */
  async send(mail: Mail): Promise<boolean> {
    try {
      if (this.transport) {
        await this.transport.sendMail({ from: this.env.MAIL_FROM, ...mail });
      } else {
        await mkdir(LOCAL_MAIL_DIR, { recursive: true });
        const file = join(LOCAL_MAIL_DIR, `${Date.now()}-${mail.to.replace(/[^a-z0-9.@-]/gi, '_')}.txt`);
        await writeFile(file, `To: ${mail.to}\nSubject: ${mail.subject}\n\n${mail.text}\n`);
      }
      return true;
    } catch (error) {
      this.logger.error(`Mail delivery failed: ${(error as Error).message}`);
      return false;
    }
  }
}
