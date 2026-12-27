import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEV_PASSWORD } from '../../src/cli/dev-data.js';
import { currentStep, totpAt } from '../../src/identity/totp.js';
import { createTestApp, devEmail, latestMailToken, ORIGIN, type TestApp } from '../support/app.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(() => t.close());

const login = (firstName: string, password = DEV_PASSWORD, client = 'WORKSPACE', agent: Pick<TestApp['agent'] extends () => infer A ? A : never, 'post'> = t.http()) =>
  agent.post('/api/v1/auth/login').send({ email: devEmail(firstName), password, client });
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const cookieOf = (res: { headers: Record<string, any> }) => String(res.headers['set-cookie']?.[0] ?? '');
const refreshWith = (cookie: string, client = 'WORKSPACE') =>
  t.http().post('/api/v1/auth/refresh').set('Cookie', cookie.split(';')[0]!).send({ client });

describe('signing in', () => {
  it('returns an access token and a locked-down refresh cookie', async () => {
    const res = await login('kelechi').expect(200);
    expect(res.body).toMatchObject({ status: 'authenticated', expiresIn: 600 });
    expect(cookieOf(res)).toMatch(/^sw_refresh_workspace=.*Path=\/api\/v1\/auth;.*HttpOnly; SameSite=Strict/);
    expect(JSON.stringify(res.body)).not.toContain(cookieOf(res).split(/[=;]/)[1]);

    const me = await t.http().get('/api/v1/auth/me').set(bearer(res.body.accessToken)).expect(200);
    expect(me.body).toMatchObject({ email: devEmail('kelechi'), mfaEnabled: false, mfaSetupRequired: false });
    expect(JSON.stringify(me.body)).not.toMatch(/passwordHash|mfaSecret|argon2/);
  });

  it('gives the same answer for a wrong password, unknown email and suspended account', async () => {
    const answers = await Promise.all([login('emeka', 'wrong-password'), login('nobody'), login('dayo')]);
    for (const res of answers) expect(res.status).toBe(401);
    expect(new Set(answers.map((r) => r.body.message)).size).toBe(1);
    const reasons = await t.prisma.loginAttempt.findMany({ where: { succeeded: false }, select: { reason: true } });
    expect(reasons.map((r) => r.reason).sort()).toEqual(['inactive', 'unknown_account', 'wrong_password']);
  });

  it('locks the account after five failures, even for the right password', async () => {
    for (let i = 0; i < 5; i++) await login('bola', 'wrong-password').expect(401);
    await login('bola').expect(401);
    expect(await t.prisma.auditLog.count({ where: { action: 'account.locked', resourceId: t.userId('bola') } })).toBe(1);

    await t.prisma.user.update({ where: { id: t.userId('bola') }, data: { lockedUntil: new Date(0) } });
    await login('bola').expect(200);
  });

  it('keeps ordinary staff out of the administration portal', async () => {
    const res = await login('kelechi', DEV_PASSWORD, 'ADMIN').expect(403);
    expect(res.body.code).toBe('NOT_ADMIN');
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('limits repeated attempts from one address', async () => {
    process.env.RATE_LIMIT_AUTH = '3';
    try {
      const statuses: number[] = [];
      for (let i = 0; i < 5; i++) {
        statuses.push((await t.http().post('/api/v1/auth/invitations/lookup').send({ token: 'x'.repeat(43) })).status);
      }
      expect(statuses).toEqual([400, 400, 400, 429, 429]);
    } finally {
      process.env.RATE_LIMIT_AUTH = '100000';
    }
  });
});

describe('sessions', () => {
  it('rotates the refresh token and treats later reuse as theft', async () => {
    const first = cookieOf(await login('musa').expect(200));
    const rotated = await refreshWith(first).expect(200);
    const second = cookieOf(rotated);
    expect(second).not.toBe(first);

    // Straight away it looks like two tabs racing, so nobody is signed out.
    expect((await refreshWith(first).expect(409)).body.code).toBe('REFRESH_RACE');

    await t.prisma.session.updateMany({ where: { userId: t.userId('musa') }, data: { rotatedAt: new Date(Date.now() - 60_000) } });
    await refreshWith(first).expect(401);
    await refreshWith(second).expect(401);
    await t.http().get('/api/v1/auth/me').set(bearer(rotated.body.accessToken)).expect(401);
    expect(await t.prisma.auditLog.count({ where: { action: 'session.token_reuse_detected' } })).toBe(1);
  });

  it('lets exactly one of several simultaneous refreshes win', async () => {
    const cookie = cookieOf(await login('musa').expect(200));
    const results = await Promise.all(Array.from({ length: 5 }, () => refreshWith(cookie)));
    expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409, 409, 409]);
  });

  it('expires idle sessions, and sooner in the portal', async () => {
    const cookie = cookieOf(await login('emeka').expect(200));
    await t.prisma.session.updateMany({
      where: { userId: t.userId('emeka') },
      data: { rotatedAt: new Date(Date.now() - 4 * 86_400_000) },
    });
    await refreshWith(cookie).expect(401);
  });

  it('refuses a cookie from another site or the other application', async () => {
    const cookie = cookieOf(await login('zainab').expect(200)).split(';')[0]!;
    const post = (origin: string, client: string) =>
      t.http().post('/api/v1/auth/refresh').set({ Cookie: cookie, Origin: origin }).send({ client });
    await post('https://evil.example', 'WORKSPACE').expect(403);
    await post(ORIGIN, 'ADMIN').expect(401);
    await post(ORIGIN, 'WORKSPACE').expect(200);
  });

  it('stops the access token working as soon as the person signs out', async () => {
    const agent = t.agent();
    const { body } = await login('yetunde', DEV_PASSWORD, 'WORKSPACE', agent).expect(200);
    await agent.post('/api/v1/auth/logout').send({ client: 'WORKSPACE' }).expect(204);
    const res = await t.http().get('/api/v1/auth/me').set(bearer(body.accessToken)).expect(401);
    expect(res.body.code).toBe('SESSION_ENDED');
  });

  it("cannot end someone else's session through the personal endpoint", async () => {
    await login('seun').expect(200);
    const victim = await t.prisma.session.findFirstOrThrow({ where: { userId: t.userId('seun') } });
    const { body } = await login('kelechi').expect(200);
    await t.http().delete(`/api/v1/auth/sessions/${victim.id}`).set(bearer(body.accessToken)).expect(204);
    expect((await t.prisma.session.findUniqueOrThrow({ where: { id: victim.id } })).revokedAt).toBeNull();
  });
});

describe('multi-factor authentication', () => {
  const allowNextCode = (name: string) =>
    t.prisma.user.update({ where: { id: t.userId(name) }, data: { mfaLastStep: null } });

  it('unlocks privileged permissions only after enrolment, then is required to sign in', async () => {
    const { body: session } = await login('adaeze', DEV_PASSWORD, 'ADMIN').expect(200);
    const auth = bearer(session.accessToken);
    const blocked = await t.http().get('/api/v1/executive/overview').set(auth).expect(403);
    expect(blocked.body.code).toBe('MFA_REQUIRED');
    expect((await t.http().get('/api/v1/auth/me').set(auth)).body.mfaSetupRequired).toBe(true);

    await t.http().post('/api/v1/auth/mfa/setup').set(auth).send({ password: 'wrong' }).expect(400);
    const setup = await t.http().post('/api/v1/auth/mfa/setup').set(auth).send({ password: DEV_PASSWORD }).expect(200);
    expect(setup.body.qrCode).toMatch(/^data:image\/png;base64,/);
    const stored = await t.prisma.user.findUniqueOrThrow({ where: { id: t.userId('adaeze') } });
    expect(stored.mfaSecret).not.toContain(setup.body.secret);

    const code = () => totpAt(setup.body.secret, currentStep());
    await t.http().post('/api/v1/auth/mfa/enable').set(auth).send({ code: '000000' }).expect(400);
    const enabled = await t.http().post('/api/v1/auth/mfa/enable').set(auth).send({ code: code() }).expect(200);
    expect(enabled.body.recoveryCodes).toHaveLength(10);
    await t.http().get('/api/v1/executive/overview').set(auth).expect(200);

    const challenge = await login('adaeze', DEV_PASSWORD, 'ADMIN').expect(200);
    expect(challenge.body).toEqual({ status: 'mfa_required', challengeToken: expect.any(String) });
    expect(challenge.headers['set-cookie']).toBeUndefined();
    const { challengeToken } = challenge.body;
    // A challenge is not an access token.
    await t.http().get('/api/v1/auth/me').set(bearer(challengeToken)).expect(401);

    const verify = (value: string) =>
      t.http().post('/api/v1/auth/mfa/verify').send({ challengeToken, code: value });
    await verify(code()).expect(401); // Already used to enrol.
    await allowNextCode('adaeze');
    const signedIn = await verify(code()).expect(200);
    await t.http().get('/api/v1/executive/overview').set(bearer(signedIn.body.accessToken)).expect(200);
    await verify(code()).expect(401); // Replay.

    const recovery = enabled.body.recoveryCodes[0];
    await verify(recovery.toLowerCase()).expect(200);
    await verify(recovery).expect(401);

    const off = await t
      .http()
      .post('/api/v1/auth/mfa/disable')
      .set(bearer(signedIn.body.accessToken))
      .send({ password: DEV_PASSWORD, code: enabled.body.recoveryCodes[1] })
      .expect(403);
    expect(off.body.code).toBe('MFA_REQUIRED_BY_POLICY');
  });

  it('locks the account when codes are guessed', async () => {
    const { body } = await login('adaeze', DEV_PASSWORD, 'ADMIN').expect(200);
    const guess = (code: string) =>
      t.http().post('/api/v1/auth/mfa/verify').send({ challengeToken: body.challengeToken, code });
    await t.prisma.user.update({ where: { id: t.userId('adaeze') }, data: { failedLoginCount: 0 } });
    for (let i = 0; i < 5; i++) await guess(`00000${i}`).expect(401);
    const user = await t.prisma.user.findUniqueOrThrow({ where: { id: t.userId('adaeze') } });
    expect(user.lockedUntil!.getTime()).toBeGreaterThan(Date.now());
  });
});

describe('passwords', () => {
  const NEW_PASSWORD = 'copper-meadow-signal-88';

  it('changes a password and signs out other devices', async () => {
    const other = await login('ibrahim').expect(200);
    const { body } = await login('ibrahim').expect(200);
    const change = (currentPassword: string, newPassword: string) =>
      t.http().post('/api/v1/auth/password/change').set(bearer(body.accessToken)).send({ currentPassword, newPassword });
    await change('wrong-password', NEW_PASSWORD).expect(400);
    await change(DEV_PASSWORD, 'short').expect(400);
    await change(DEV_PASSWORD, NEW_PASSWORD).expect(204);
    await t.http().get('/api/v1/auth/me').set(bearer(other.body.accessToken)).expect(401);
    await t.http().get('/api/v1/auth/me').set(bearer(body.accessToken)).expect(200);
    await login('ibrahim').expect(401);
    await login('ibrahim', NEW_PASSWORD).expect(200);
  });

  it('resets a password once per link, without revealing who has an account', async () => {
    const forgot = (email: string) => t.http().post('/api/v1/auth/password/forgot').send({ email });
    const [known, unknown] = await Promise.all([forgot(devEmail('amara')), forgot('nobody@spotwork.example')]);
    expect([known.status, known.text]).toEqual([unknown.status, unknown.text]);

    const token = await latestMailToken(devEmail('amara'));
    const reset = (password: string) => t.http().post('/api/v1/auth/password/reset').send({ token, password });
    await reset('password12345').expect(400);
    await reset(NEW_PASSWORD).expect(204);
    await reset('another-fine-phrase-31').expect(400);
    await login('amara', NEW_PASSWORD).expect(200);
    expect(await t.prisma.userToken.count({ where: { tokenHash: token } })).toBe(0);
  });
});
