'use client';

import { useQuery } from '@tanstack/react-query';
import { Maximize2, Mic, MicOff, Minimize2, MonitorUp, Move, Phone, PhoneOff, Video, VideoOff } from 'lucide-react';
import { type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { api, type Schemas } from '../lib/api';
import { cn } from '../lib/cn';
import { fullName } from '../lib/format';
import { useMe } from '../lib/session';
import { ConfirmButton } from '../ui/dialog';
import { Avatar, Button } from '../ui/primitives';
import { toast } from '../ui/toast';
import { answerCall, type Call, callPerson, declineCall, endCall, leaveCalls, type Other, startCall, type Talk, toggleCamera, toggleMicrophone, toggleScreen, useCalls } from './calls';

const failed = (error: unknown) => toast(error instanceof Error ? error.message : 'The call could not be made. Try again.');

/** To call the other person of a direct conversation, or anyone by who they are. */
export function CallButtons({ channelId, userId, name, labelled }: { channelId?: string; userId?: string; name: string; labelled?: boolean }) {
  const me = useMe();
  const inCall = useCalls((s) => s.talk !== null);
  if (userId === me.id) return null;
  const call = (video: boolean) => void (channelId ? startCall(channelId, video) : callPerson(userId!, video)).catch(failed);
  return (
    <>
      <Button variant={labelled ? 'secondary' : 'ghost'} size={labelled ? 'md' : 'icon'} disabled={inCall} aria-label={`Audio call with ${name}`} title="Audio call" onClick={() => call(false)}>
        <Phone aria-hidden /> {labelled ? 'Call' : null}
      </Button>
      <Button variant={labelled ? 'secondary' : 'ghost'} size={labelled ? 'md' : 'icon'} disabled={inCall} aria-label={`Video call with ${name}`} title="Video call" onClick={() => call(true)}>
        <Video aria-hidden /> {labelled ? 'Video' : null}
      </Button>
    </>
  );
}

/** Calls everyone in a group or channel, or joins the call they already have. */
export function GroupCallButtons({ channelId, name, people, canCall }: { channelId: string; name: string; /** With the caller. */ people: number; canCall: boolean }) {
  const inCall = useCalls((s) => s.talk !== null);
  const going = useCalls((s) => s.going.find((c) => c.channelId === channelId && c.group && c.place !== 'IN' && c.people.length > 0));
  const most = useQuery({ queryKey: ['calls', 'setup'], queryFn: () => api<Schemas['CallSetupDto']>('/calls/setup'), staleTime: Infinity }).data?.mostPeople ?? 8;
  if (going) {
    return (
      <Button size="sm" disabled={inCall} onClick={() => void answerCall(going, going.video).catch(failed)}>
        {going.video ? <Video aria-hidden /> : <Phone aria-hidden />} Join call ({going.people.length})
      </Button>
    );
  }
  if (!canCall || people < 2) return null;
  // Ringing half a company by mistake is not easily taken back.
  if (people > most && !inCall) {
    return ([[false, Phone], [true, Video]] as const).map(([video, Icon]) => (
      <ConfirmButton
        key={String(video)}
        variant="ghost"
        tone="primary"
        trigger={<Icon aria-hidden />}
        label={`${video ? 'Video' : 'Audio'} call with everyone in ${name}`}
        title={`Call everyone in ${name}?`}
        description={`It rings for each of the ${people - 1} others who is online. The first ${most} people can be in the call at once, you included.`}
        confirm="Call everyone"
        onConfirm={() => startCall(channelId, video, true)}
      />
    ));
  }
  return ([[false, Phone], [true, Video]] as const).map(([video, Icon]) => (
    <Button key={String(video)} variant="ghost" size="icon" disabled={inCall} aria-label={`${video ? 'Video' : 'Audio'} call with everyone in ${name}`} title={`${video ? 'Video' : 'Audio'} call with everyone`} onClick={() => void startCall(channelId, video, true).catch(failed)}>
      <Icon aria-hidden />
    </Button>
  ));
}

/** Held once for each window, above every page, so that a call goes on while one works. */
export function Calls() {
  const talk = useCalls((s) => s.talk);
  const going = useCalls((s) => s.going);
  useEffect(() => {
    window.addEventListener('pagehide', leaveCalls);
    return () => {
      window.removeEventListener('pagehide', leaveCalls);
      leaveCalls();
    };
  }, []);
  return (
    <>
      {going.filter((c) => c.place === 'RINGING' && talk?.call?.id !== c.id).map((c) => <Ringing key={c.id} call={c} busy={talk !== null} />)}
      {talk ? <CallWindow talk={talk} /> : null}
    </>
  );
}

function Ringing({ call, busy }: { call: Call; busy: boolean }) {
  const name = fullName(call.person);
  useRinging(`${name} is calling you`);
  const what = call.group ? `Group ${call.video ? 'video' : 'audio'} call, ${call.name}` : call.video ? 'Video call' : 'Audio call';
  return (
    <section role="alertdialog" aria-label={`${name} is calling you`} className="fixed top-20 left-1/2 z-[55] flex w-[min(31rem,calc(100vw-2rem))] -translate-x-1/2 flex-wrap items-center gap-3 rounded-xl border border-line bg-raised p-4 shadow-xl">
      <Avatar person={call.person} tinted className="size-11" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold break-words">{name}</p>
        <p className="text-sm break-words text-muted">{what}, ringing</p>
      </div>
      <div className="flex w-full flex-wrap gap-2">
        <Button className="flex-1" disabled={busy} onClick={() => void answerCall(call, call.video).catch(failed)}>
          {call.video ? <Video aria-hidden /> : <Phone aria-hidden />} Answer
        </Button>
        {call.video ? (
          <Button variant="secondary" disabled={busy} onClick={() => void answerCall(call, false).catch(failed)}>
            Without camera
          </Button>
        ) : null}
        <Button variant="danger" onClick={() => void declineCall(call)}>
          <PhoneOff aria-hidden /> Decline
        </Button>
      </div>
    </section>
  );
}

/** A soft double tone, and a notice from the browser when SpotWork is not in front. */
function useRinging(title: string) {
  useEffect(() => {
    const sound = new AudioContext();
    const ring = () => {
      for (const at of [0, 0.35]) {
        const [tone, volume] = [sound.createOscillator(), sound.createGain()];
        tone.frequency.value = 520;
        volume.gain.setValueAtTime(0, sound.currentTime + at);
        volume.gain.linearRampToValueAtTime(0.12, sound.currentTime + at + 0.03);
        volume.gain.linearRampToValueAtTime(0, sound.currentTime + at + 0.28);
        tone.connect(volume).connect(sound.destination);
        tone.start(sound.currentTime + at);
        tone.stop(sound.currentTime + at + 0.3);
      }
    };
    ring();
    const timer = setInterval(ring, 2500);
    const notice = document.hidden && 'Notification' in window && Notification.permission === 'granted' ? new Notification(title, { tag: 'spotwork-call' }) : null;
    notice?.addEventListener('click', () => window.focus());
    return () => {
      clearInterval(timer);
      notice?.close();
      void sound.close();
    };
  }, [title]);
}

const PHASES: Record<Exclude<Talk['phase'], 'talking'>, string> = {
  starting: 'Asking your browser for the microphone',
  ringing: 'Ringing',
  connecting: 'Connecting',
  interrupted: 'The connection is weak. Trying again',
};

function CallWindow({ talk }: { talk: Talk }) {
  const [large, setLarge] = useState(false);
  const { call, me, others, phase } = talk;
  const place = usePlace(large);
  const name = call?.name ?? 'New call';
  const group = call?.group ?? false;
  const only = group ? undefined : others[0];
  const mine = me.picture ? <Player stream={talk.mine} label="Your own picture" className={cn('absolute inset-0 size-full', me.picture === 'camera' ? '-scale-x-100 object-cover' : 'object-contain')} /> : null;
  return (
    <section
      ref={place.element}
      aria-label={call ? `Call with ${name}` : 'New call'}
      style={place.style}
      className={cn(
        'fixed z-[45] flex flex-col overflow-hidden rounded-xl border border-white/15 bg-[#0b1833] text-white shadow-2xl',
        large ? 'inset-3 sm:inset-6' : cn('max-h-[calc(100dvh-2rem)]', group ? 'w-[min(30rem,calc(100vw-2rem))]' : 'w-[min(23rem,calc(100vw-2rem))]', !place.style && 'right-4 bottom-24'),
      )}
    >
      {others.map((o) => <Sound key={o.person.seat} stream={o.sound} />)}
      <header {...place.bar} className={cn('flex items-center gap-2 px-4 py-3', !large && 'cursor-move touch-none select-none')}>
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold">{name}</h2>
          <p role="status" className="text-sm text-[#c5d0e6]">
            {phase === 'talking' ? <Clock since={talk.since!} /> : PHASES[phase]}
            {phase === 'talking' && only && !only.shown.microphone ? '. Their microphone is off' : null}
            {group && call && phase !== 'starting' ? `. ${others.length + 1} in the call${call.ringing ? `, ringing for ${call.ringing}` : ''}` : null}
          </p>
        </div>
        {large ? null : (
          <Control name="Move the call window" hint="Drag it, press it for the next corner, or use the arrow keys" onClick={place.next} onKeyDown={place.keys}>
            <Move />
          </Control>
        )}
        <Control name={large ? 'Make smaller' : 'Make larger'} onClick={() => setLarge(!large)}>
          {large ? <Minimize2 /> : <Maximize2 />}
        </Control>
      </header>
      {group ? (
        <div role="group" aria-label="Pictures" tabIndex={0} className="min-h-0 flex-1 overflow-y-auto bg-black/40">
          <ul aria-label="People in the call" className={cn('grid min-h-full gap-1 p-1', large && 'auto-rows-[minmax(9rem,1fr)]', others.length + (mine ? 1 : 0) > 1 && 'grid-cols-2', large && others.length > 3 && 'lg:grid-cols-3')}>
            {others.map((o) => <Tile key={o.person.seat} other={o} large={large} />)}
            {mine ? (
              <li className={tile(large)}>
                {mine}
                <Name>You</Name>
              </li>
            ) : null}
            {!others.length && !mine ? <li className="flex aspect-video items-center justify-center text-sm text-[#c5d0e6]">Waiting for the others</li> : null}
          </ul>
        </div>
      ) : (
        <div className={cn('relative flex items-center justify-center bg-black/40', large ? 'min-h-0 flex-1' : 'aspect-video')}>
          {only?.shown.picture && only.picture ? <Picture of={only} name={name} /> : call ? <Avatar person={call.person} tinted className="size-20 text-2xl" /> : null}
          {mine ? <div className="absolute right-3 bottom-3 aspect-video w-28 overflow-hidden rounded-md border border-white/30 bg-black">{mine}</div> : null}
        </div>
      )}
      {talk.notice ? <p role="alert" className="px-4 pt-3 text-sm text-[#ffd98a]">{talk.notice}</p> : null}
      <div className="flex shrink-0 items-center justify-center gap-3 p-4">
        <Control name={me.microphone ? 'Turn microphone off' : 'Turn microphone on'} off={!me.microphone} onClick={toggleMicrophone}>
          {me.microphone ? <Mic /> : <MicOff />}
        </Control>
        <Control name={me.picture === 'camera' ? 'Turn camera off' : 'Turn camera on'} off={me.picture !== 'camera'} onClick={() => void toggleCamera()}>
          {me.picture === 'camera' ? <Video /> : <VideoOff />}
        </Control>
        <Control name={me.picture === 'screen' ? 'Stop sharing your screen' : 'Share your screen'} off={me.picture !== 'screen'} onClick={() => void toggleScreen()}>
          <MonitorUp />
        </Control>
        <button type="button" aria-label={group ? 'Leave call' : 'End call'} title={group ? 'Leave call' : 'End call'} onClick={() => void endCall()} className="flex size-11 items-center justify-center rounded-full bg-[#c62839] text-white outline-offset-2 outline-white hover:bg-[#a81f2f] focus-visible:outline-2 [&_svg]:size-5">
          <PhoneOff aria-hidden />
        </button>
      </div>
    </section>
  );
}

const Picture = ({ of: o, name }: { of: Other; name: string }) => (
  <Player stream={o.picture} label={`Picture of ${name}`} className={cn('absolute inset-0 size-full', o.shown.picture === 'screen' ? 'object-contain' : 'object-cover')} />
);

const Name = ({ children }: { children: ReactNode }) => (
  <p className="absolute bottom-1 left-1 flex max-w-[calc(100%-0.5rem)] items-center gap-1 rounded bg-[#0b1833]/85 px-1.5 py-0.5 text-xs [&_svg]:size-3 [&_svg]:shrink-0">{children}</p>
);

/** Made larger, they share the room there is. */
const tile = (large: boolean) => cn('relative flex min-h-0 items-center justify-center overflow-hidden rounded-md bg-black/40', !large && 'aspect-video');

function Tile({ other: o, large }: { other: Other; large: boolean }) {
  const name = fullName(o.person);
  return (
    <li className={tile(large)}>
      {o.shown.picture && o.picture ? <Picture of={o} name={name} /> : <Avatar person={o.person} tinted className="size-14 text-xl" />}
      <Name>
        {o.connected && !o.shown.microphone ? <MicOff aria-label="Microphone off" /> : null}
        <span className="truncate">
          {name}
          {o.connected ? '' : o.lost ? ', cannot be reached' : ', connecting'}
        </span>
      </Name>
    </li>
  );
}

type Spot = { x: number; y: number };
const EDGE = 16;
/** Where it was put last, for the next call as well. */
let lastSpot: Spot | null = null;

/** Lets the window be put anywhere on the screen: by dragging its top, by pressing its button, or with the arrow keys. */
function usePlace(large: boolean) {
  const element = useRef<HTMLElement>(null);
  const [spot, setSpot] = useState(lastSpot);
  const held = useRef<(Spot & { from: Spot; moving: boolean }) | null>(null);
  /** Letting go of the button after dragging it is not a press. */
  const dragged = useRef(false);
  const put = ({ x, y }: Spot) => {
    const box = element.current?.getBoundingClientRect();
    if (!box) return;
    const within = (n: number, most: number) => Math.round(Math.max(EDGE / 2, Math.min(n, most - EDGE / 2)));
    lastSpot = { x: within(x, window.innerWidth - box.width), y: within(y, window.innerHeight - box.height) };
    setSpot(lastSpot);
  };
  const here = (): Spot => {
    const box = element.current!.getBoundingClientRect();
    return { x: box.left, y: box.top };
  };
  // It stays in sight when the browser gets smaller, and when it grows itself.
  useEffect(() => {
    if (large || !element.current) return;
    const keep = () => lastSpot && put(lastSpot);
    const watch = new ResizeObserver(keep);
    watch.observe(element.current);
    window.addEventListener('resize', keep);
    return () => {
      watch.disconnect();
      window.removeEventListener('resize', keep);
    };
  }, [large]);
  const release = () => (held.current = null);
  return {
    element,
    style: large || !spot ? undefined : { left: spot.x, top: spot.y },
    bar: large
      ? {}
      : {
          onPointerDown: (e: PointerEvent<HTMLElement>) => {
            if (e.button !== 0) return;
            // A press on the other buttons is theirs. The one for moving can be dragged as well.
            const button = (e.target as Element).closest('button');
            if (button && !button.dataset.moves) return;
            const at = here();
            dragged.current = false;
            // From the start, or a quick hand is gone before the window follows.
            (button ?? e.currentTarget).setPointerCapture(e.pointerId);
            held.current = { x: e.clientX - at.x, y: e.clientY - at.y, from: { x: e.clientX, y: e.clientY }, moving: false };
          },
          onPointerMove: (e: PointerEvent<HTMLElement>) => {
            const h = held.current;
            if (!h) return;
            // A hand that shakes a little while pressing is not dragging.
            if (!h.moving && Math.hypot(e.clientX - h.from.x, e.clientY - h.from.y) < 5) return;
            h.moving = dragged.current = true;
            put({ x: e.clientX - h.x, y: e.clientY - h.y });
          },
          onPointerUp: release,
          onPointerCancel: release,
        },
    /** The next corner, clockwise. */
    next: () => {
      if (dragged.current) return void (dragged.current = false);
      const box = element.current!.getBoundingClientRect();
      const left = box.left + box.width / 2 < window.innerWidth / 2;
      const top = box.top + box.height / 2 < window.innerHeight / 2;
      const [right, bottom] = [window.innerWidth, window.innerHeight];
      put(left && top ? { x: right, y: EDGE } : top ? { x: right, y: bottom } : left ? { x: EDGE, y: EDGE } : { x: EDGE, y: bottom });
    },
    keys: (e: KeyboardEvent) => {
      const step = { ArrowLeft: [-40, 0], ArrowRight: [40, 0], ArrowUp: [0, -40], ArrowDown: [0, 40] }[e.key];
      if (!step) return;
      e.preventDefault();
      const at = here();
      put({ x: at.x + step[0]!, y: at.y + step[1]! });
    },
  };
}

function Control({ name, hint, off, onClick, onKeyDown, children }: { name: string; hint?: string; off?: boolean; onClick: () => void; onKeyDown?: (e: KeyboardEvent) => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={name} title={hint ?? name} data-moves={onKeyDown ? true : undefined} onClick={onClick} onKeyDown={onKeyDown} className={cn('flex size-11 shrink-0 items-center justify-center rounded-full border border-white/25 outline-offset-2 outline-white hover:bg-white/20 focus-visible:outline-2 [&_svg]:size-5', off === false ? 'bg-white text-[#0b1833] hover:bg-white/85' : 'bg-white/10')}>
      {children}
    </button>
  );
}

/** What they say. Apart from their picture, so that it is heard whether or not there is one. */
function Sound({ stream }: { stream: MediaStream | null }) {
  const element = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const el = element.current;
    if (!el || !stream) return;
    el.srcObject = stream;
    const play = () => void el.play().catch(() => undefined);
    play();
    // Some browsers hold sound back until the page is touched.
    document.addEventListener('pointerdown', play);
    document.addEventListener('keydown', play);
    return () => {
      document.removeEventListener('pointerdown', play);
      document.removeEventListener('keydown', play);
    };
  }, [stream]);
  return <audio ref={element} autoPlay />;
}

/** Only pictures. Always silent: one's own voice must not come back, and theirs has its own player. */
function Player({ stream, label, className }: { stream: MediaStream | null; label: string; className?: string }) {
  const element = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = element.current;
    if (!el || el.srcObject === stream) return;
    el.srcObject = stream;
    if (stream) void el.play().catch(() => undefined);
  }, [stream]);
  return <video ref={element} aria-label={label} autoPlay playsInline muted className={className} />;
}

function Clock({ since }: { since: number }) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const s = Math.max(0, Math.floor((now - since) / 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  // Read aloud once, not every second.
  return <span aria-live="off">{s >= 3600 ? `${Math.floor(s / 3600)}:` : ''}{two(Math.floor(s / 60) % 60)}:{two(s % 60)}</span>;
}
