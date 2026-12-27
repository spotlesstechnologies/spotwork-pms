import { describe, expect, it } from 'vitest';
import { PasswordService } from '../../src/identity/password.service.js';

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
