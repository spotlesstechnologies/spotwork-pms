import { Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { badRequest } from '../common/errors.js';

// OWASP Argon2id baseline: 19 MiB, 2 passes, 1 lane. The library defaults to Argon2id.
const OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };

@Injectable()
export class PasswordService {
  private readonly decoy = hash('no account has this password', OPTIONS);

  hash(password: string) {
    return hash(password, OPTIONS);
  }

  /** Costs the same when there is no account, so timing does not reveal which emails exist. */
  async verify(storedHash: string | null | undefined, password: string): Promise<boolean> {
    const matches = await verify(storedHash ?? (await this.decoy), password);
    return matches && Boolean(storedHash);
  }

  /** Length is enforced by the DTO; this rejects the guesses an attacker tries first. */
  assertAcceptable(password: string, email: string) {
    const lower = password.toLowerCase();
    const local = email.split('@')[0] ?? '';
    const predictable =
      new Set(lower).size < 5 ||
      (local.length >= 4 && lower.includes(local)) ||
      ['password', 'spotwork', 'spotless', '12345678', 'qwerty'].some((w) => lower.includes(w));
    if (predictable) {
      throw badRequest('WEAK_PASSWORD', 'That password is too easy to guess. Try several unrelated words.');
    }
  }
}
