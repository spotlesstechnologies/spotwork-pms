import { type NextRequest, NextResponse } from 'next/server';

/** A fresh nonce per response: only scripts this server rendered may run. */
export function withSecurityHeaders(request: NextRequest, { microphone = false } = {}): NextResponse {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const dev = process.env.NODE_ENV === 'development';
  const api = process.env.API_URL ?? 'http://localhost:4000';
  const policy = [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' data: blob:`,
    // Pictures and voice notes are fetched with the caller's token, then shown from memory.
    `media-src 'self' blob:`,
    `font-src 'self'`,
    `connect-src 'self' ${new URL(api).origin} ${new URL(api).origin.replace(/^http/, 'ws')}${dev ? ' ws:' : ''}`,
    `worker-src 'self'`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
  ].join('; ');

  const headers = new Headers(request.headers);
  headers.set('x-nonce', nonce);
  headers.set('Content-Security-Policy', policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('Content-Security-Policy', policy);
  response.headers.set('X-Content-Type-Options', 'nosniff');
  // Invitation and reset links must never leak through the Referer header.
  response.headers.set('Referrer-Policy', 'no-referrer');
  response.headers.set('Permissions-Policy', `camera=(), microphone=(${microphone ? 'self' : ''}), geolocation=()`);
  if (!dev) response.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  return response;
}
