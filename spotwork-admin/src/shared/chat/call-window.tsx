'use client';

import { Maximize2, Mic, MicOff, Minimize2, MonitorUp, Phone, PhoneOff, Video, VideoOff } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { cn } from '../lib/cn';
import { fullName } from '../lib/format';
import { useMe } from '../lib/session';
import { Avatar, Button } from '../ui/primitives';
import { toast } from '../ui/toast';
import { answerCall, type Call, callPerson, declineCall, endCall, leaveCalls, startCall, type Talk, toggleCamera, toggleMicrophone, toggleScreen, useCalls } from './calls';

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

/** Held once for each window, above every page, so that a call goes on while one works. */
export function Calls() {
  const talk = useCalls((s) => s.talk);
  const ringing = useCalls((s) => s.ringing);
  useEffect(() => {
    window.addEventListener('pagehide', leaveCalls);
    return () => {
      window.removeEventListener('pagehide', leaveCalls);
      leaveCalls();
    };
  }, []);
  return (
    <>
      {ringing.map((c) => (
        <Ringing key={c.id} call={c} busy={talk !== null} />
      ))}
      {talk ? <CallWindow talk={talk} /> : null}
    </>
  );
}

function Ringing({ call, busy }: { call: Call; busy: boolean }) {
  const name = fullName(call.person);
  useRinging(`${name} is calling you`);
  return (
    <section role="alertdialog" aria-label={`${name} is calling you`} className="fixed top-20 left-1/2 z-[55] flex w-[min(31rem,calc(100vw-2rem))] -translate-x-1/2 flex-wrap items-center gap-3 rounded-xl border border-line bg-raised p-4 shadow-xl">
      <Avatar person={call.person} tinted className="size-11" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold break-words">{name}</p>
        <p className="text-sm text-muted">{call.video ? 'Video call' : 'Audio call'}, ringing</p>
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
  const { call, me, them, phase } = talk;
  const name = call ? fullName(call.person) : 'New call';
  const showThem = them.picture !== null && phase !== 'connecting';
  return (
    <section
      aria-label={call ? `Call with ${name}` : 'New call'}
      className={cn(
        'fixed z-[45] flex flex-col overflow-hidden rounded-xl border border-white/15 bg-[#0b1833] text-white shadow-2xl',
        large ? 'inset-3 sm:inset-6' : 'right-4 bottom-24 w-[min(23rem,calc(100vw-2rem))]',
      )}
    >
      <header className="flex items-center gap-3 px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold">{name}</h2>
          <p role="status" className="text-sm text-[#c5d0e6]">
            {phase === 'talking' ? <Clock since={talk.since!} /> : PHASES[phase]}
            {phase === 'talking' && !them.microphone ? '. Their microphone is off' : null}
          </p>
        </div>
        <Control name={large ? 'Make smaller' : 'Make larger'} onClick={() => setLarge(!large)}>
          {large ? <Minimize2 /> : <Maximize2 />}
        </Control>
      </header>
      <div className={cn('relative flex items-center justify-center bg-black/40', large ? 'min-h-0 flex-1' : 'aspect-video')}>
        {/* Carries their voice as well, so it stays even when there is no picture. */}
        <Player stream={talk.theirs} label={`Picture of ${name}`} className={cn('size-full', them.picture === 'screen' ? 'object-contain' : 'object-cover', !showThem && 'sr-only')} />
        {showThem ? null : call ? <Avatar person={call.person} tinted className="size-20 text-2xl" /> : null}
        {me.picture ? (
          <Player stream={talk.mine} label="Your own picture" muted className={cn('absolute right-3 bottom-3 aspect-video w-28 rounded-md border border-white/30 bg-black object-cover', me.picture === 'camera' && '-scale-x-100')} />
        ) : null}
      </div>
      {talk.notice ? <p role="alert" className="px-4 pt-3 text-sm text-[#ffd98a]">{talk.notice}</p> : null}
      <div className="flex items-center justify-center gap-3 p-4">
        <Control name={me.microphone ? 'Turn microphone off' : 'Turn microphone on'} off={!me.microphone} onClick={toggleMicrophone}>
          {me.microphone ? <Mic /> : <MicOff />}
        </Control>
        <Control name={me.picture === 'camera' ? 'Turn camera off' : 'Turn camera on'} off={me.picture !== 'camera'} onClick={() => void toggleCamera()}>
          {me.picture === 'camera' ? <Video /> : <VideoOff />}
        </Control>
        <Control name={me.picture === 'screen' ? 'Stop sharing your screen' : 'Share your screen'} off={me.picture !== 'screen'} onClick={() => void toggleScreen()}>
          <MonitorUp />
        </Control>
        <button type="button" aria-label="End call" title="End call" onClick={() => void endCall()} className="flex size-11 items-center justify-center rounded-full bg-[#c62839] text-white outline-offset-2 outline-white hover:bg-[#a81f2f] focus-visible:outline-2 [&_svg]:size-5">
          <PhoneOff aria-hidden />
        </button>
      </div>
    </section>
  );
}

function Control({ name, off, onClick, children }: { name: string; off?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={name} title={name} onClick={onClick} className={cn('flex size-11 items-center justify-center rounded-full border border-white/25 outline-offset-2 outline-white hover:bg-white/20 focus-visible:outline-2 [&_svg]:size-5', off === false ? 'bg-white text-[#0b1833] hover:bg-white/85' : 'bg-white/10')}>
      {children}
    </button>
  );
}

function Player({ stream, label, muted, className }: { stream: MediaStream | null; label: string; muted?: boolean; className?: string }) {
  const element = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = element.current;
    if (!el || el.srcObject === stream) return;
    el.srcObject = stream;
    if (stream) void el.play().catch(() => undefined);
  }, [stream]);
  return <video ref={element} aria-label={label} autoPlay playsInline muted={muted} className={className} />;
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
