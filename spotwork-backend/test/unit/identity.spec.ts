import { describe, expect, it } from 'vitest';
import { decrypt, encrypt } from '../../src/common/crypto.js';
import { PasswordService } from '../../src/identity/password.service.js';
import { base32Decode, base32Encode, currentStep, generateSecret, matchTotp, totpAt } from '../../src/identity/totp.js';

describe('totp', () => {
  // RFC 6238 appendix B, SHA-1, truncated from eight digits to six.
  const secret = base32Encode(Buffer.from('12345678901234567890'));
  it.each([
    [59, '287082'],
    [1111111109, '081804'],
    [1111111111, '050471'],
    [1234567890, '005924'],
    [2000000000, '279037'],
    [20000000000, '353130'],
  ])('matches the RFC vector at %i', (seconds, code) => {
    expect(totpAt(secret, currentStep(seconds * 1000))).toBe(code);
  });

  it('accepts one step of drift and no more', () => {
    const now = 1_700_000_000_000;
    const step = currentStep(now);
    expect(matchTotp(secret, totpAt(secret, step - 1), now)).toBe(step - 1);
    expect(matchTotp(secret, totpAt(secret, step + 1), now)).toBe(step + 1);
    expect(matchTotp(secret, totpAt(secret, step - 2), now)).toBeNull();
    expect(matchTotp(secret, 'abc', now)).toBeNull();
  });

  it('round-trips base32', () => {
    const generated = generateSecret();
    expect(generated).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Encode(base32Decode(generated))).toBe(generated);
  });
});

describe('encryption', () => {
  const key = Buffer.alloc(32, 7).toString('base64');

  it('round-trips and never repeats a ciphertext', () => {
    expect(decrypt(encrypt('secret', key), key)).toBe('secret');
    expect(encrypt('secret', key)).not.toBe(encrypt('secret', key));
  });

  it('rejects tampering and the wrong key', () => {
    const [iv, tag, body] = encrypt('secret', key).split('.');
    expect(() => decrypt([iv, tag, `${body!.startsWith('A') ? 'B' : 'A'}${body!.slice(1)}`].join('.'), key)).toThrow();
    expect(() => decrypt(encrypt('secret', key), Buffer.alloc(32, 8).toString('base64'))).toThrow();
  });
});

describe('passwords', () => {
  const service = new PasswordService();

  it('uses Argon2id', async () => {
    const hash = await service.hash('violet-harbour-lantern');
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(await service.verify(hash, 'violet-harbour-lantern')).toBe(true);
    expect(await service.verify(hash, 'violet-harbour-lanterns')).toBe(false);
  });

  it('never accepts a password for a missing account, even the decoy', async () => {
    expect(await service.verify(null, 'no account has this password')).toBe(false);
  });

  it.each(['Password12345', 'aaaaaaaaaaaa', 'adaeze-is-great', 'SpotWork-2026!'])('rejects %s', (password) => {
    expect(() => service.assertAcceptable(password, 'adaeze@spotwork.example')).toThrow('too easy');
  });
});
