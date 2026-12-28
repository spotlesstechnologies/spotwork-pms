import { createHmac, timingSafeEqual } from 'node:crypto';

const same = (a: string, b: string) => {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
};
const hmac = (secret: string, body: string | Buffer) => createHmac('sha256', secret).update(body).digest('hex');

/** For what SpotWork sends. The time is signed too, so that the receiver can refuse an old message sent again. */
export const signOutgoing = (secret: string, seconds: number, body: string) => `t=${seconds},v1=${hmac(secret, `${seconds}.${body}`)}`;

/** GitHub signs the exact bytes it sent, so they must not be parsed and written again first. */
export const fromGitHub = (secret: string, body: Buffer, header: unknown) => typeof header === 'string' && same(header, `sha256=${hmac(secret, body)}`);

/** GitLab sends the secret itself. */
export const fromGitLab = (secret: string, header: unknown) => typeof header === 'string' && same(hmac('gitlab', header), hmac('gitlab', secret));
