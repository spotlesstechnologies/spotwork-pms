import { Inject, Injectable } from '@nestjs/common';
import { randomToken, sha256 } from '../common/crypto.js';
import { ENV, type Env } from '../config/env.js';
import type { UserTokenType } from '../generated/prisma/client.js';
import { type Mail, MailService } from '../mail/mail.service.js';
import type { Tx } from '../prisma/prisma.service.js';

const LIFETIME_MS: Record<UserTokenType, number> = {
  INVITATION: 7 * 24 * 3_600_000,
  PASSWORD_RESET: 30 * 60_000,
};
/** One passed on by hand may wait for the person to read a message. */
const HANDED_RESET_MS = 24 * 3_600_000;

/** One-time emailed links. Tokens travel in the URL fragment, which servers never see or log. */
@Injectable()
export class InvitationService {
  constructor(
    private readonly mail: MailService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Replaces any earlier unused token of the same type. */
  async issue(tx: Tx, userId: string, type: UserTokenType, handed = false): Promise<string> {
    const token = randomToken();
    await tx.userToken.updateMany({ where: { userId, type, usedAt: null }, data: { usedAt: new Date() } });
    await tx.userToken.create({
      data: { userId, type, handed, tokenHash: sha256(token), expiresAt: new Date(Date.now() + (handed && type === 'PASSWORD_RESET' ? HANDED_RESET_MS : LIFETIME_MS[type])) },
    });
    return token;
  }

  find(tx: Tx, token: string, type: UserTokenType) {
    return tx.userToken.findFirst({
      where: { tokenHash: sha256(token), type, usedAt: null, expiresAt: { gt: new Date() } },
      include: { user: { include: { profile: true } } },
    });
  }

  /** True for exactly one caller, even when two race. */
  async consume(tx: Tx, id: string): Promise<boolean> {
    const { count } = await tx.userToken.updateMany({ where: { id, usedAt: null }, data: { usedAt: new Date() } });
    return count === 1;
  }

  /** Its page in the workspace, for an email or for an administrator to pass on. */
  invitationLink(token: string): string {
    return `${this.env.WORKSPACE_URL}/accept-invite#${token}`;
  }

  resetLink(token: string): string {
    return `${this.env.WORKSPACE_URL}/reset-password#${token}`;
  }

  /** For an administrator to pass on. */
  async handedResetLink(tx: Tx, userId: string): Promise<string> {
    return this.resetLink(await this.issue(tx, userId, 'PASSWORD_RESET', true));
  }

  sendInvitation(to: string, firstName: string, token: string): Promise<boolean> {
    return this.mail.send(this.compose(to, firstName, 'Set up your SpotWork account', [
      'You have been invited to SpotWork, the workplace for everyone at Spotless Technologies.',
      `Choose a password to activate your account:\n${this.invitationLink(token)}`,
      'The link works once and expires in 7 days.',
    ]));
  }

  sendPasswordReset(to: string, firstName: string, token: string): Promise<boolean> {
    return this.mail.send(this.compose(to, firstName, 'Reset your SpotWork password', [
      `Choose a new password:\n${this.resetLink(token)}`,
      'The link works once and expires in 30 minutes. If you did not ask for this, ignore this message.',
    ]));
  }

  private compose(to: string, firstName: string, subject: string, paragraphs: string[]): Mail {
    return { to, subject, text: [`Hello ${firstName},`, ...paragraphs].join('\n\n') };
  }
}
