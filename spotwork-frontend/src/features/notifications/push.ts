import { api } from '@/shared/lib/api';

/** Whoever turned notifications on in this browser. */
const OWNER = 'spotwork.push';
const WORKER = '/push-worker.js';

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const subscription = async () => (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription() ?? null;

/** Whether this browser shows this person's notifications. */
export async function pushIsOn(userId: string): Promise<boolean> {
  return pushSupported() && Notification.permission === 'granted' && localStorage.getItem(OWNER) === userId && (await subscription()) !== null;
}

/** Asks the browser, which asks the person. False when they refuse. */
export async function turnPushOn(key: string, userId: string): Promise<boolean> {
  if ((await Notification.requestPermission()) !== 'granted') return false;
  await navigator.serviceWorker.register(WORKER);
  const { pushManager } = await navigator.serviceWorker.ready;
  // One made for another installation, or for someone else, cannot be used.
  await (await pushManager.getSubscription())?.unsubscribe();
  await tell(await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
  localStorage.setItem(OWNER, userId);
  return true;
}

export async function turnPushOff(): Promise<void> {
  const found = await subscription();
  localStorage.removeItem(OWNER);
  if (!found) return;
  await found.unsubscribe();
  await api('/notifications/devices/remove', { method: 'POST', body: { endpoint: found.endpoint } });
}

/** A subscription belongs to one sign-in, so each new one takes it up again. Someone else's is ended. */
export async function keepPush(userId: string): Promise<void> {
  if (!pushSupported()) return;
  const found = await subscription();
  if (!found) return;
  if (localStorage.getItem(OWNER) === userId) await tell(found);
  else {
    await found.unsubscribe();
    localStorage.removeItem(OWNER);
  }
}

function tell(s: PushSubscription) {
  const { endpoint, keys } = s.toJSON();
  return api('/notifications/devices', { method: 'POST', body: { endpoint, p256dh: keys?.p256dh, auth: keys?.auth } });
}
