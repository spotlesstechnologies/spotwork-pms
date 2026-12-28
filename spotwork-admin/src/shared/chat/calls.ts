import { create } from 'zustand';
import { api, ApiError, type Schemas } from '../lib/api';
import { fullName } from '../lib/format';
import { toast } from '../ui/toast';
import { type Link, openLink, type Shown } from './call-link';

export type Call = Schemas['CallDto'];
/** Someone else in the call. */
export interface Other {
  person: Call['people'][number];
  shown: Shown;
  sound: MediaStream | null;
  picture: MediaStream | null;
  connected: boolean;
  /** Could not be reached for a while. It goes on trying. */
  lost: boolean;
}
export interface Talk {
  /** Null while the browser still asks for the microphone. */
  call: Call | null;
  phase: 'starting' | 'ringing' | 'connecting' | 'talking' | 'interrupted';
  me: Shown;
  mine: MediaStream | null;
  others: Other[];
  /** When they first heard each other. */
  since: number | null;
  notice: string;
}
/** One call at a time in a window, and every call that rings or that could be joined. */
export const useCalls = create<{ talk: Talk | null; going: Call[] }>(() => ({ talk: null, going: [] }));

const HERE_EVERY = 20_000;
const SILENT: Shown = { microphone: false, picture: null };
const OVER: Record<NonNullable<Call['outcome']>, (who: string) => string> = {
  ANSWERED: () => 'The call has ended',
  MISSED: (who) => `${who} did not answer. They will see that you called`,
  DECLINED: (who) => `${who} cannot talk now`,
  CANCELLED: () => 'The call has ended',
  BUSY: (who) => `${who} is in another call. They will see that you called`,
};
const over = (c: Call) =>
  !c.group ? OVER[c.outcome ?? 'ANSWERED'](fullName(c.person)) : c.outcome === 'MISSED' || c.outcome === 'DECLINED' ? 'Nobody could join. Whoever missed it will see that you called' : 'The call has ended';

/** One for each other person, by their seat. */
const links = new Map<string, Link>();
let seat = '';
let heardUpTo = 0;
let pulling = false;
let pullAgain = false;
let timers: ReturnType<typeof setTimeout>[] = [];
let setup: Promise<Schemas['CallSetupDto']> | null = null;

const talk = () => useCalls.getState().talk;
const change = (next: Partial<Talk>) => useCalls.setState((s) => (s.talk ? { talk: { ...s.talk, ...next } } : s));
const forget = (id: string) => useCalls.setState((s) => ({ going: s.going.filter((c) => c.id !== id) }));
const remember = (call: Call) => useCalls.setState((s) => ({ going: [...s.going.filter((c) => c.id !== call.id), call] }));
const changeOther = (at: string, next: Partial<Other>) => useCalls.setState((s) => (s.talk ? { talk: { ...s.talk, others: s.talk.others.map((o) => (o.person.seat === at ? { ...o, ...next } : o)) } } : s));
const why = (error: unknown) => (error instanceof Error ? error.message : 'That did not work. Try again.');
const getSetup = () => {
  setup ??= api<Schemas['CallSetupDto']>('/calls/setup').catch((e: unknown) => {
    setup = null;
    throw e;
  });
  return setup;
};

/** The microphone, and the camera when asked for. Whatever is refused or missing is left out, and said. */
const CAMERA = (group: boolean) => ({ video: group ? { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { max: 20 } } : { width: { ideal: 1280 }, height: { ideal: 720 } } });
async function devices(camera: boolean, group: boolean): Promise<{ stream: MediaStream; notice: string }> {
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
  if (camera) await add('camera', CAMERA(group));
  return { stream, notice: missing.length ? `Your ${missing.join(' and ')} could not be used. Allow it in the browser, beside the address.` : '' };
}
const shownBy = (s: MediaStream): Shown => ({ microphone: s.getAudioTracks().some((x) => x.enabled), picture: s.getVideoTracks().length ? 'camera' : null });

async function begin(camera: boolean, group: boolean, make: (seat: string) => Promise<Call>) {
  if (talk()) throw new Error('You are already in a call. End it first.');
  seat = crypto.randomUUID();
  heardUpTo = 0;
  const token = seat;
  useCalls.setState({ talk: { call: null, phase: 'starting', me: SILENT, mine: null, others: [], since: null, notice: '' } });
  let stream: MediaStream | null = null;
  try {
    const got = await devices(camera, group);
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
    timers.push(setInterval(() => void check(), HERE_EVERY));
    if (call.mine && call.state === 'RINGING') {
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

export const startCall = (channelId: string, video: boolean, group = false) => begin(video, group, (s) => api<Call>('/calls', { method: 'POST', body: { channelId, video, seat: s } }));
export const callPerson = async (userId: string, video: boolean) => {
  const { id } = await api<Schemas['ChannelDto']>('/chat/conversations', { method: 'POST', body: { userIds: [userId] } });
  await startCall(id, video);
};
export const answerCall = (call: Call, camera: boolean) => begin(camera, call.group, (s) => api<Call>(`/calls/${call.id}/answer`, { method: 'POST', body: { seat: s } }));
export async function declineCall(call: Call) {
  forget(call.id);
  await api(`/calls/${call.id}/end`, { method: 'POST' }).catch((e: unknown) => toast(why(e)));
}
export async function endCall(keepalive = false) {
  const { call } = talk() ?? {};
  // Nobody has to wait for the server to stop hearing them.
  close();
  if (call) {
    const ended = await api<Call>(`/calls/${call.id}/end`, { method: 'POST', keepalive }).catch(() => null);
    if (ended?.outcome === 'MISSED') toast(over(ended));
  }
}

function close() {
  timers.forEach(clearTimeout);
  timers = [];
  links.forEach((l) => l.close());
  links.clear();
  seat = '';
  talk()?.mine?.getTracks().forEach((x) => x.stop());
  useCalls.setState({ talk: null });
}

/** Brings this window in line with what the server says of its call. */
function follow(call: Call) {
  const now = talk();
  if (!now || (now.call && now.call.id !== call.id)) return;
  if (call.state === 'ENDED' || call.place !== 'IN' || call.seat !== seat) {
    close();
    // Someone alone in a group is told by the empty window that the others left.
    toast(call.state === 'ENDED' ? over(call) : 'You are no longer in the call');
    return;
  }
  const here = new Set(call.people.map((p) => p.seat));
  for (const [at, link] of links) {
    if (here.has(at)) continue;
    link.close();
    links.delete(at);
  }
  const others = call.people.map((person) => now.others.find((o) => o.person.seat === person.seat) ?? { person, shown: SILENT, sound: null, picture: null, connected: false, lost: false });
  change({ call, others, ...(!others.length ? { phase: 'ringing' } : now.phase === 'starting' || now.phase === 'ringing' ? { phase: 'connecting' } : {}) });
  void join(call).catch((e: unknown) => {
    toast(why(e));
    void endCall();
  });
}

/** Whether any of them can be heard decides what the whole call says of itself. */
function weigh() {
  const now = talk();
  if (!now?.others.length) return;
  if (now.others.some((o) => o.connected)) change({ phase: 'talking', since: now.since ?? Date.now() });
  else if (now.since) change({ phase: 'interrupted' });
}

async function join(call: Call) {
  const { iceServers } = await getSetup();
  const mySeat = seat;
  for (const { seat: at } of call.people) {
    const now = talk();
    if (now?.call?.id !== call.id || seat !== mySeat) return;
    if (links.has(at) || !now.others.some((o) => o.person.seat === at)) continue;
    const link = openLink({
      iceServers,
      // Both know both seats, so they agree on who begins without asking.
      offers: mySeat < at,
      send: (data) => api(`/calls/${call.id}/signals`, { method: 'POST', body: { seat: mySeat, to: at, data } }),
      onStream: (kind, stream) => changeOther(at, kind === 'audio' ? { sound: stream } : { picture: stream }),
      onShown: (shown) => changeOther(at, { shown }),
      onConnected: (connected) => {
        changeOther(at, connected ? { connected, lost: false } : { connected });
        weigh();
      },
      onLost: (reason) => {
        if (links.get(at) !== link) return;
        // In a group the server says who has left, and the others go on.
        if (call.group) return changeOther(at, { connected: false, lost: true });
        toast(reason === 'left' ? 'The call has ended' : 'The call was lost: the two of you could not reach each other');
        void endCall();
      },
    });
    links.set(at, link);
    link.show(now.me);
    await link.use('audio', now.mine?.getAudioTracks()[0] ?? null);
    await link.use('video', now.mine?.getVideoTracks()[0] ?? null);
  }
  await pull();
}

/** Fetches what the other browsers said, one fetch at a time and in order. */
async function pull() {
  const id = talk()?.call?.id;
  if (!id || !links.size) return;
  if (pulling) {
    pullAgain = true;
    return;
  }
  pulling = true;
  const mySeat = seat;
  try {
    do {
      pullAgain = false;
      const { items } = await api<Schemas['SignalListDto']>(`/calls/${id}/signals`, { query: { seat: mySeat, after: heardUpTo } });
      for (const s of items) {
        if (seat !== mySeat) return;
        const link = links.get(s.from);
        // Someone this window has not heard of yet. What they said waits until it has.
        if (!link) {
          void heardOfCall(id);
          return;
        }
        heardUpTo = s.id;
        // One person's trouble does not hold up the others.
        void link.take(s.data).catch(() => undefined);
      }
    } while (pullAgain as boolean);
  } catch {
    // The regular check asks again.
  } finally {
    pulling = false;
    if (seat && seat !== mySeat) void pull();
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
  if (!call || call.state === 'ENDED') forget(id);
  else remember(call);
  if (call && talk()?.call?.id === id) follow(call);
}
export const heardSignal = (id: string) => void (talk()?.call?.id === id ? pull() : undefined);
/** After a break in the connection anything may have happened. */
export async function catchUpCalls() {
  void check();
  const now = await api<Schemas['CallListDto']>('/calls/current').catch(() => null);
  if (now) useCalls.setState({ going: now.items });
}
/** Signed out, or the window closes. */
export function leaveCalls() {
  if (talk()) void endCall(true);
  useCalls.setState({ going: [] });
}

const tell = (me: Shown) => {
  change({ me });
  links.forEach((l) => l.show(me));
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
  await Promise.all([...links.values()].map((l) => l.use('video', track)));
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
    const [track] = (await navigator.mediaDevices.getUserMedia(CAMERA(talk()?.call?.group ?? false))).getVideoTracks();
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
