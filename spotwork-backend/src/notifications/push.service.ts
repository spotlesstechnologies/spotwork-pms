import { Inject, Injectable, Logger } from '@nestjs/common';
import webPush from 'web-push';
import { ENV, type Env } from '../config/env.js';
import { badRequest } from '../common/errors.js';

export interface Device {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** The push services of the browsers. The address comes from the browser, so nothing else may be called. */
const SERVICES = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'];
const SERVICE_SUFFIXES = ['.push.services.mozilla.com', '.push.apple.com', '.notify.windows.com'];

@Injectable()
export class PushService {
  private readonly logger = new Logger('Push');
  /** Browsers need it to subscribe. Null when no keys are configured. */
  readonly publicKey: string | null;

  constructor(@Inject(ENV) private readonly env: Env) {
    this.publicKey = env.VAPID_PUBLIC_KEY || null;
    if (this.publicKey) webPush.setVapidDetails(env.WORKSPACE_URL.startsWith('https:') ? env.WORKSPACE_URL : 'mailto:admin@spotwork.local', env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
  }

  assertKnownService(endpoint: string) {
    const { protocol, hostname, username, port } = new URL(endpoint);
    const known = protocol === 'https:' && !username && !port && (SERVICES.includes(hostname) || SERVICE_SUFFIXES.some((s) => hostname.endsWith(s)));
    const local = this.env.NODE_ENV === 'test' && hostname === '127.0.0.1';
    if (!known && !local) throw badRequest('UNKNOWN_PUSH_SERVICE', 'This browser uses a notification service that SpotWork does not know.');
  }

  /** The text is encrypted for the browser, so its push service cannot read it. False when the device is gone for good. */
  async send(device: Device, message: { title: string; body: string; link: string }): Promise<boolean> {
    const { endpoint, p256dh, auth } = device;
    try {
      const request = webPush.generateRequestDetails({ endpoint, keys: { p256dh, auth } }, JSON.stringify(message), { TTL: 86_400, urgency: 'normal' });
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: request.headers as Record<string, string>,
        body: request.body ? new Uint8Array(request.body) : undefined,
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
      await response.body?.cancel();
      if (response.status === 404 || response.status === 410) return false;
      if (!response.ok) this.logger.warn(`${new URL(endpoint).hostname} answered ${response.status}`);
    } catch (error) {
      this.logger.warn(`${new URL(endpoint).hostname}: ${(error as Error).message}`);
    }
    return true;
  }
}
