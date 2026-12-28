/** What each browser tells the other about itself while they talk. */
export interface Shown {
  microphone: boolean;
  /** A camera or a screen. */
  picture: 'camera' | 'screen' | null;
}
type Signal = { description: RTCSessionDescriptionInit } | { candidates: RTCIceCandidateInit[] };

interface Options {
  iceServers: RTCIceServer[];
  /** One side always makes the offer, so that two can never cross. */
  offers: boolean;
  send: (data: string) => Promise<unknown>;
  /** Sound and picture apart: a player given both keeps quiet until the first picture, which in an audio call never comes. */
  onStream: (kind: 'audio' | 'video', stream: MediaStream) => void;
  onShown: (shown: Shown) => void;
  onConnected: (connected: boolean) => void;
  /** The other browser hung up, or could not be reached for too long. */
  onLost: (reason: 'left' | 'unreachable') => void;
}
export interface Link {
  take: (data: string) => Promise<void>;
  use: (kind: 'audio' | 'video', track: MediaStreamTrack | null) => Promise<void>;
  show: (shown: Shown) => void;
  close: () => void;
}

const BATCH = 150;
const GIVE_UP = 25_000;

/** Sound and pictures straight between two browsers, encrypted by both. Knows nothing of SpotWork. */
export function openLink({ iceServers, offers, send, onStream, onShown, onConnected, onLost }: Options): Link {
  const peer = new RTCPeerConnection({ iceServers });
  const channel = peer.createDataChannel('shown', { negotiated: true, id: 0 });
  const tracks: Partial<Record<'audio' | 'video', MediaStreamTrack | null>> = {};
  let shown: Shown | null = null;
  let closed = false;
  let batch: RTCIceCandidateInit[] = [];
  let batchTimer: ReturnType<typeof setTimeout> | undefined;
  let lostTimer: ReturnType<typeof setTimeout> | undefined;

  const say = (signal: Signal) => send(JSON.stringify(signal)).catch(() => undefined);
  /** Both kinds are agreed on at the start, so a camera can come and go without agreeing again. */
  const attach = () =>
    Promise.all(
      peer.getTransceivers().map(async (t) => {
        const kind = t.receiver.track.kind as 'audio' | 'video';
        t.direction = 'sendrecv';
        if (tracks[kind] !== undefined) await t.sender.replaceTrack(tracks[kind] ?? null);
      }),
    );
  const offer = async (iceRestart = false) => {
    await peer.setLocalDescription(await peer.createOffer({ iceRestart }));
    await say({ description: peer.localDescription!.toJSON() });
  };

  peer.addEventListener('icecandidate', ({ candidate }) => {
    if (!candidate) return;
    batch.push(candidate.toJSON());
    batchTimer ??= setTimeout(() => {
      batchTimer = undefined;
      const candidates = batch;
      batch = [];
      if (!closed) void say({ candidates });
    }, BATCH);
  });
  peer.addEventListener('track', ({ track }) => {
    onStream(track.kind as 'audio' | 'video', new MediaStream([track]));
  });
  const waitForThem = () => {
    lostTimer ??= setTimeout(() => {
      if (!closed) onLost('unreachable');
    }, GIVE_UP);
  };
  peer.addEventListener('connectionstatechange', () => {
    if (closed) return;
    const connected = peer.connectionState === 'connected';
    onConnected(connected);
    if (connected) {
      clearTimeout(lostTimer);
      lostTimer = undefined;
    } else waitForThem();
    if (peer.connectionState === 'failed' && offers) void offer(true).catch(() => undefined);
  });
  channel.addEventListener('open', () => {
    if (shown) channel.send(JSON.stringify(shown));
  });
  channel.addEventListener('message', ({ data }) => {
    const said = JSON.parse(data as string) as Partial<Shown>;
    onShown({ microphone: said.microphone === true, picture: said.picture === 'camera' || said.picture === 'screen' ? said.picture : null });
  });
  channel.addEventListener('close', () => {
    if (!closed) onLost('left');
  });
  waitForThem();

  if (offers) {
    peer.addTransceiver('audio');
    peer.addTransceiver('video');
  }
  let turn: Promise<void> = offers ? attach().then(() => offer()) : Promise.resolve();
  turn.catch(() => undefined);

  const hear = async (signal: Partial<{ description: RTCSessionDescriptionInit; candidates: RTCIceCandidateInit[] }>) => {
    if (closed) return;
    if (signal.description) {
      await peer.setRemoteDescription(signal.description);
      if (signal.description.type === 'offer') {
        await attach();
        await peer.setLocalDescription();
        await say({ description: peer.localDescription!.toJSON() });
      }
    }
    // One way that does not work leaves the others.
    for (const c of signal.candidates ?? []) await peer.addIceCandidate(c).catch(() => undefined);
  };

  return {
    /** In the order they were sent. */
    take(data) {
      turn = turn.catch(() => undefined).then(() => hear(JSON.parse(data) as Signal));
      return turn;
    },
    async use(kind, track) {
      tracks[kind] = track;
      await Promise.all(peer.getTransceivers().filter((t) => t.receiver.track.kind === kind).map((t) => t.sender.replaceTrack(track)));
    },
    show(next) {
      shown = next;
      if (channel.readyState === 'open') channel.send(JSON.stringify(next));
    },
    close() {
      closed = true;
      clearTimeout(batchTimer);
      clearTimeout(lostTimer);
      peer.close();
    },
  };
}
