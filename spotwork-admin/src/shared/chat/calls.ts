import { create } from 'zustand';
import { api, ApiError, type Schemas } from '../lib/api';
import { fullName } from '../lib/format';
import { toast } from '../ui/toast';
import { type Link, openLink, type Shown } from './call-link';

export type Call = Schemas['CallDto'];
export interface Talk {
  /** Null while the browser still asks for the microphone. */
  call: Call | null;
  phase: 'starting' | 'ringing' | 'connecting' | 'talking' | 'interrupted';
  me: Shown;
  them: Shown;
  mine: MediaStream | null;
  theirs: MediaStream | null;
  /** When they first heard each other. */
  since: number | null;
  notice: string;
}
/** One call at a time in a window, and whoever is ringing. */
export const useCalls = create<{ talk: Talk | null; ringing: Call[] }>(() => ({ talk: null, ringing: [] }));

const HERE_EVERY = 20_000;
const SILENT: Shown = { microphone: false, picture: null };
const OVER: Record<NonNullable<Call['outcome']>, (who: string) => string> = {
  ANSWERED: () => 'The call has ended',
  MISSED: (who) => `${who} did not answer. They will see that you called`,
  DECLINED: (who) => `${who} cannot talk now`,
  CANCELLED: () => 'The call has ended',
  BUSY: (who) => `${who} is in another call. They will see that you called`,
};

let link: Link | null = null;
let seat = '';
let heardUpTo = 0;
let pulling = false;
let pullAgain = false;
let timers: ReturnType<typeof setTimeout>[] = [];
let setup: Promise<Schemas['CallSetupDto']> | null = null;

const talk = () => useCalls.getState().talk;
const change = (next: Partial<Talk>) => useCalls.setState((s) => (s.talk ? { talk: { ...s.talk, ...next } } : s));
const forget = (id: string) => useCalls.setState((s) => ({ ringing: s.ringing.filter((c) => c.id !== id) }));
const why = (error: unknown) => (error instanceof Error ? error.message : 'That did not work. Try again.');
const getSetup = () => {
  setup ??= api<Schemas['CallSetupDto']>('/calls/setup').catch((e: unknown) => {
    setup = null;
    throw e;
  });
  return setup;
};

/** The microphone, and the camera when asked for. Whatever is refused or missing is left out, and said. */
async function devices(camera: boolean): Promise<{ stream: MediaStream; notice: string }> {
  // Only undefined where the browser hides it: on an address that is not secure.
  const media = navigator.mediaDevices as MediaDevices | undefined;
  if (!media) throw new Error('This browser allows calls only on a secure address, one that starts with https.');
  const stream = new MediaStream();
  const missing: string[] = [];
  const add = async (name: string, wanted: MediaStreamConstraints) => {
    try {
      for (const track of (await media.getUserMedia(wanted)).getTracks()) stream.addTrack(track);
    } catch {
      missing.push(name);
    }
  };
  await add('microphone', { audio: { echoCancellation: true, noiseSuppression: true } });
  if (camera) await add('camera', { video: { width: { ideal: 1280 }, height: { ideal: 720 } } });
  return { stream, notice: missing.length ? `Your ${missing.join(' and ')} could not be used. Allow it in the browser, beside the address.` : '' };
}
const shownBy = (s: MediaStream): Shown => ({ microphone: s.getAudioTracks().some((x) => x.enabled), picture: s.getVideoTracks().length ? 'camera' : null });

async function begin(camera: boolean, make: (seat: string) => Promise<Call>) {
  if (talk()) throw new Error('You are already in a call. End it first.');
  seat = crypto.randomUUID();
  heardUpTo = 0;
  const token = seat;
  useCalls.setState({ talk: { call: null, phase: 'starting', me: SILENT, them: SILENT, mine: null, theirs: null, since: null, notice: '' } });
  let stream: MediaStream | null = null;
  try {
    const got = await devices(camera);
    stream = got.stream;
    // Given up while the browser was asking.
    if (seat !== token || !talk()) return stream.getTracks().forEach((x) => x.stop());
    change({ mine: stream, me: shownBy(stream), notice: got.notice });
    const call = await make(token);
    if (seat !== token || !talk()) {
      stream.getTracks().forEach((x) => x.stop());
      await api(`/calls/${call.id}/end`, { method: 'POST' });
      return;
    }
    forget(call.id);
    timers.push(setInterval(() => void check(), HERE_EVERY));
    if (call.mine) {
      const { ringSeconds } = await getSetup();
      timers.push(setTimeout(() => { if (talk()?.phase === 'ringing') void endCall(); }, ringSeconds * 1000));
    }
    follow(call);
  } catch (error) {
    if (seat === token) close();
    stream?.getTracks().forEach((x) => x.stop());
    throw error;
  }
}

export const startCall = (channelId: string, video: boolean) => begin(video, (s) => api<Call>('/calls', { method: 'POST', body: { channelId, video, seat: s } }));
export const callPerson = async (userId: string, video: boolean) => {
  const { id } = await api<Schemas['ChannelDto']>('/chat/conversations', { method: 'POST', body: { userIds: [userId] } });
  await startCall(id, video);
};
export const answerCall = (call: Call, camera: boolean) => begin(camera, (s) => api<Call>(`/calls/${call.id}/answer`, { method: 'POST', body: { seat: s } }));
export async function declineCall(call: Call) {
  forget(call.id);
  await api(`/calls/${call.id}/end`, { method: 'POST' }).catch((e: unknown) => toast(why(e)));
}
export async function endCall() {
  const { call } = talk() ?? {};
  // Nobody has to wait for the server to stop hearing them.
  close();
  if (call) {
    const ended = await api<Call>(`/calls/${call.id}/end`, { method: 'POST' }).catch(() => null);
    if (ended?.outcome === 'MISSED') toast(OVER.MISSED(fullName(ended.person)));
  }
}

function close() {
  timers.forEach(clearTimeout);
  timers = [];
  link?.close();
  link = null;
  seat = '';
  talk()?.mine?.getTracks().forEach((x) => x.stop());
  useCalls.setState({ talk: null });
}

/** Brings this window in line with what the server says of its call. */
function follow(call: Call) {
  const now = talk();
  if (!now || (now.call && now.call.id !== call.id)) return;
  if (call.state === 'ENDED' || (call.state === 'ACTIVE' && call.seat !== seat)) {
    close();
    toast(OVER[call.outcome ?? 'ANSWERED'](fullName(call.person)));
    return;
  }
  change({ call, ...(call.state === 'RINGING' ? { phase: 'ringing' } : {}) });
  if (call.state === 'ACTIVE' && !link) void join(call).catch((e: unknown) => { toast(why(e)); void endCall(); });
}

async function join(call: Call) {
  change({ phase: 'connecting' });
  const { iceServers } = await getSetup();
  const now = talk();
  if (link || now?.call?.id !== call.id) return;
  const mySeat = seat;
  const made = openLink({
    iceServers,
    offers: call.mine,
    send: (data) => api(`/calls/${call.id}/signals`, { method: 'POST', body: { seat: mySeat, data } }),
    onStream: (theirs) => change({ theirs }),
    onShown: (them) => change({ them }),
    onConnected: (connected) => change(connected ? { phase: 'talking', since: talk()?.since ?? Date.now() } : talk()?.since ? { phase: 'interrupted' } : {}),
    onLost: (reason) => {
      if (link !== made) return;
      toast(reason === 'left' ? 'The call has ended' : 'The call was lost: the two of you could not reach each other');
      void endCall();
    },
  });
  link = made;
  link.show(now.me);
  await link.use('audio', now.mine?.getAudioTracks()[0] ?? null);
  await link.use('video', now.mine?.getVideoTracks()[0] ?? null);
  await pull();
}

/** Fetches what the other browser said, one fetch at a time and in order. */
async function pull() {
  const id = talk()?.call?.id;
  if (!id || !link) return;
  if (pulling) {
    pullAgain = true;
    return;
  }
  pulling = true;
  try {
    do {
      pullAgain = false;
      const { items } = await api<Schemas['SignalListDto']>(`/calls/${id}/signals`, { query: { seat, after: heardUpTo } });
      for (const s of items) {
        if (talk()?.call?.id !== id) return;
        heardUpTo = s.id;
        await link?.take(s.data);
      }
    } while (pullAgain as boolean);
  } catch {
    // The regular check asks again.
  } finally {
    pulling = false;
  }
}

/** Says that this window is still there, and hears of anything it missed. */
async function check() {
  const id = talk()?.call?.id;
  if (!id) return;
  try {
    follow(await api<Call>(`/calls/${id}/here`, { method: 'POST', body: { seat } }));
    await pull();
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) close();
  }
}

/** Told by the live connection. */
export async function heardOfCall(id: string) {
  const call = await api<Call>(`/calls/${id}`).catch(() => null);
  if (!call) return forget(id);
  if (talk()?.call?.id === id) return follow(call);
  if (call.state === 'RINGING' && !call.mine) useCalls.setState((s) => ({ ringing: [...s.ringing.filter((c) => c.id !== id), call] }));
  else forget(id);
}
export const heardSignal = (id: string) => void (talk()?.call?.id === id ? pull() : undefined);
/** After a break in the connection anything may have happened. */
export async function catchUpCalls() {
  void check();
  const now = await api<Schemas['CallListDto']>('/calls/current').catch(() => null);
  if (now) useCalls.setState({ ringing: now.items.filter((c) => c.state === 'RINGING' && !c.mine) });
}
/** Signed out, or the window closes. */
export function leaveCalls() {
  if (talk()) void endCall();
  useCalls.setState({ ringing: [] });
}

const tell = (me: Shown) => {
  change({ me });
  link?.show(me);
};
/** Swaps the picture that is sent: a camera, a screen, or none. */
async function picture(kind: Shown['picture'], track: MediaStreamTrack | null) {
  const now = talk();
  if (!now?.mine) return track?.stop();
  now.mine.getVideoTracks().forEach((x) => {
    x.stop();
    now.mine!.removeTrack(x);
  });
  if (track) now.mine.addTrack(track);
  await link?.use('video', track);
  // A new object, so that the small picture of oneself follows.
  change({ mine: new MediaStream(now.mine.getTracks()) });
  tell({ ...now.me, picture: kind });
}

export function toggleMicrophone() {
  const now = talk();
  const track = now?.mine?.getAudioTracks()[0];
  if (!now || !track) return change({ notice: 'Your microphone could not be used. Allow it in the browser, beside the address, and call again.' });
  track.enabled = !track.enabled;
  tell({ ...now.me, microphone: track.enabled });
}
export async function toggleCamera() {
  if (talk()?.me.picture === 'camera') return picture(null, null);
  try {
    const [track] = (await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } } })).getVideoTracks();
    await picture('camera', track ?? null);
    change({ notice: '' });
  } catch {
    change({ notice: 'Your camera could not be used. Allow it in the browser, beside the address.' });
  }
}
export async function toggleScreen() {
  if (talk()?.me.picture === 'screen') return picture(null, null);
  try {
    const [track] = (await navigator.mediaDevices.getDisplayMedia({ video: true })).getVideoTracks();
    // The browser has its own button to stop sharing.
    track?.addEventListener('ended', () => { if (talk()?.me.picture === 'screen') void picture(null, null); });
    await picture(track ? 'screen' : null, track ?? null);
  } catch {
    // Changing one's mind in the browser's own question is not a fault.
  }
}
