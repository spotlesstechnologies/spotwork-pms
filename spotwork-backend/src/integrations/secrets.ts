import { createHmac } from 'node:crypto';

/**
 * The secret shared with one webhook or repository. It is worked out, never
 * stored, so a copy of the database does not give it away. A new version gives
 * a new secret, and so does a new JWT_SECRET.
 */
export const sharedSecret = (serverKey: string, use: 'webhook' | 'code', id: string, version: number) =>
  createHmac('sha256', serverKey).update(`spotwork:${use}:${id}:${version}`).digest('base64url');
