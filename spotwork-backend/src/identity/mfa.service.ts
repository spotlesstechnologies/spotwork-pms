import { Inject, Injectable } from '@nestjs/common';
import { toDataURL } from 'qrcode';
import type { Principal } from '../access/decorators.js';
import { AccessService } from '../access/access.service.js';
import { isPrivileged } from '../access/catalog.js';
import { AuditService } from '../audit/audit.service.js';
import { decrypt, encrypt, sha256 } from '../common/crypto.js';
import { badRequest, conflict, forbidden } from '../common/errors.js';
import { ENV, type Env } from '../config/env.js';
import type { User } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { randomBytes } from 'node:crypto';
import { PasswordService } from './password.service.js';
import { SessionService } from './session.service.js';
import { base32Encode, generateSecret, matchTotp, otpauthUrl } from './totp.js';

const invalidCode = () => badRequest('INVALID_CODE', 'That code is not valid. Check your authenticator app.');
const normaliseRecovery = (code: string) => code.toUpperCase().replace(/[^A-Z2-7]/g, '');

@Injectable()
export class MfaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Stores an unconfirmed secret. Nothing changes until `enable` proves the app works. */
  async begin(me: Principal, password: string) {
    const user = await this.confirmPassword(me, password);
    if (user.mfaEnabledAt) throw conflict('MFA_ALREADY_ENABLED', 'Multi-factor authentication is already on.');
    const secret = generateSecret();
    await this.prisma.user.update({
      where: { id: me.userId },
      data: { mfaSecret: encrypt(secret, this.env.DATA_ENCRYPTION_KEY), mfaLastStep: null },
    });
    return { secret, qrCode: await toDataURL(otpauthUrl(secret, me.email), { margin: 1, width: 208 }) };
  }

  /** Recovery codes are returned once and stored only as hashes. */
  async enable(me: Principal, code: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: me.userId } });
    if (user.mfaEnabledAt) throw conflict('MFA_ALREADY_ENABLED', 'Multi-factor authentication is already on.');
    if (!(await this.consumeTotp(user, code))) throw invalidCode();

    const codes = Array.from({ length: 10 }, () => base32Encode(randomBytes(10)));
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: me.userId }, data: { mfaEnabledAt: new Date() } });
      await tx.mfaRecoveryCode.deleteMany({ where: { userId: me.userId } });
      await tx.mfaRecoveryCode.createMany({ data: codes.map((c) => ({ userId: me.userId, codeHash: sha256(c) })) });
      await tx.session.update({ where: { id: me.sessionId }, data: { mfaVerifiedAt: new Date() } });
      await this.sessions.revoke(tx, { userId: me.userId, id: { not: me.sessionId } }, 'mfa_enabled');
      await this.audit.record(tx, { action: 'mfa.enabled', resourceType: 'user', resourceId: me.userId });
    });
    return { recoveryCodes: codes.map((c) => c.match(/.{4}/g)!.join('-')) };
  }

  async disable(me: Principal, password: string, code: string) {
    const user = await this.confirmPassword(me, password);
    const entitled = await this.access.entitlementsOf(this.prisma, me.userId);
    if (this.env.REQUIRE_MFA_FOR_PRIVILEGED && entitled.permissions.some(isPrivileged)) {
      throw forbidden('Your role requires multi-factor authentication.', 'MFA_REQUIRED_BY_POLICY');
    }
    if (!user.mfaEnabledAt || !(await this.verify(user, code))) throw invalidCode();
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: me.userId },
        data: { mfaEnabledAt: null, mfaSecret: null, mfaLastStep: null },
      });
      await tx.mfaRecoveryCode.deleteMany({ where: { userId: me.userId } });
      await this.audit.record(tx, { action: 'mfa.disabled', resourceType: 'user', resourceId: me.userId });
    });
  }

  /** Accepts an authenticator code or a recovery code. Either works only once. */
  async verify(user: User, code: string): Promise<boolean> {
    if (/^\d{6}$/.test(code)) return this.consumeTotp(user, code);
    const { count } = await this.prisma.mfaRecoveryCode.updateMany({
      where: { userId: user.id, codeHash: sha256(normaliseRecovery(code)), usedAt: null },
      data: { usedAt: new Date() },
    });
    return count === 1;
  }

  private async consumeTotp(user: User, code: string): Promise<boolean> {
    if (!user.mfaSecret) return false;
    const step = matchTotp(decrypt(user.mfaSecret, this.env.DATA_ENCRYPTION_KEY), code);
    if (step === null) return false;
    const { count } = await this.prisma.user.updateMany({
      where: { id: user.id, OR: [{ mfaLastStep: null }, { mfaLastStep: { lt: step } }] },
      data: { mfaLastStep: step },
    });
    return count === 1;
  }

  private async confirmPassword(me: Principal, password: string): Promise<User> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: me.userId } });
    if (!(await this.passwords.verify(user.passwordHash, password))) {
      throw badRequest('WRONG_PASSWORD', 'That password is not correct.');
    }
    return user;
  }
}
