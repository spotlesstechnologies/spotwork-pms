import { lookup as resolve } from 'node:dns';
import { request } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';

/**
 * Sends to an address that an administrator typed in. It must never reach the
 * network SpotWork itself runs in: that is where databases and the sign-in
 * details of cloud servers are. The address is checked when connecting, not
 * before, so that a name cannot point elsewhere in between.
 */
const inside = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24],
  ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) inside.addSubnet(net, bits, 'ipv4');
const outsideV6 = new BlockList();
outsideV6.addSubnet('2000::', 3, 'ipv6');
// Within the public range, these carry an IPv4 address or lead nowhere.
const oddV6 = new BlockList();
for (const [net, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16]] as const) oddV6.addSubnet(net, bits, 'ipv6');

export function isPublicAddress(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) return !inside.check(ip, 'ipv4');
  return kind === 6 && outsideV6.check(ip, 'ipv6') && !oddV6.check(ip, 'ipv6');
}

/** Why an address cannot be used, or null. */
export function refuseUrl(address: string): string | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return 'That is not a complete address.';
  }
  if (url.protocol !== 'https:') return 'The address must begin with https://';
  if (url.username || url.password) return 'Leave the user name and password out of the address.';
  if (url.port && url.port !== '443' && Number(url.port) < 1024) return 'That port cannot be used.';
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) ? !isPublicAddress(host) : !host.includes('.') || /\.(local|internal|localhost|home\.arpa)\.?$/i.test(host)) return 'That address is not on the public internet.';
  return null;
}

const publicOnly: LookupFunction = (host, options, done) =>
  resolve(host, { ...options, all: true }, (error, found) => {
    if (error) return done(error, []);
    if (!found.length || found.some((a) => !isPublicAddress(a.address))) return done(Object.assign(new Error('not public'), { code: 'NOT_PUBLIC' }), []);
    if (options.all) done(null, found);
    else done(null, found[0]!.address, found[0]!.family);
  });

export interface Answer {
  status: number | null;
  error: string;
}
const WAIT = 10_000;

/** Follows no redirects, and keeps nothing of what is answered. */
export function safePost(address: string, headers: Record<string, string>, body: string): Promise<Answer> {
  const refused = refuseUrl(address);
  if (refused) return Promise.resolve({ status: null, error: refused });
  return new Promise((finish) => {
    const failed = (e: NodeJS.ErrnoException) => finish({ status: null, error: REASONS[e.code ?? ''] ?? 'The other side could not be reached.' });
    const req = request(address, { method: 'POST', headers: { ...headers, 'content-length': String(Buffer.byteLength(body)) }, lookup: publicOnly, agent: false, signal: AbortSignal.timeout(WAIT) }, (res) => {
      const status = res.statusCode ?? 0;
      finish({ status, error: status >= 200 && status < 300 ? '' : status >= 300 && status < 400 ? 'It answered with another address. Enter that one instead.' : `It answered with ${status}.` });
      res.destroy();
    });
    req.on('error', failed);
    req.end(body);
  });
}

const REASONS: Record<string, string> = {
  NOT_PUBLIC: 'That address is not on the public internet.',
  ENOTFOUND: 'No such address was found.',
  ECONNREFUSED: 'The other side refused the connection.',
  ABORT_ERR: 'It did not answer within ten seconds.',
  CERT_HAS_EXPIRED: 'Its certificate has expired.',
  DEPTH_ZERO_SELF_SIGNED_CERT: 'Its certificate is not from a known authority.',
};
