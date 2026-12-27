'use client';

import { Mic } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatLength } from '@/shared/lib/format';
import { FormError } from '@/shared/ui/form';
import { Button } from '@/shared/ui/primitives';

const LONGEST = 600;
/** The first can be played by every browser; the others by most. */
const KINDS: [type: string, ending: string][] = [
  ['audio/mp4;codecs=mp4a.40.2', 'm4a'],
  ['audio/webm;codecs=opus', 'webm'],
  ['audio/ogg;codecs=opus', 'ogg'],
];

/** Records only between Record and Done, and says so for as long as it does. */
export function useRecorder(onDone: (note: File, seconds: number) => void) {
  const recorder = useRef<MediaRecorder | null>(null);
  const [seconds, setSeconds] = useState<number | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const here = useRef(true);
  // Leaving the conversation ends it, and the microphone is let go.
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      finish(recorder.current, false);
    };
  }, []);

  const start = async () => {
    setError(null);
    setStarting(true);
    try {
      const sound = await navigator.mediaDevices.getUserMedia({ audio: true });
      const [type, ending] = KINDS.find(([t]) => MediaRecorder.isTypeSupported(t)) ?? ['', 'audio'];
      const r = new MediaRecorder(sound, type ? { mimeType: type } : {});
      const pieces: Blob[] = [];
      const began = performance.now();
      const length = () => Math.floor((performance.now() - began) / 1000);
      const clock = setInterval(() => {
        setSeconds(length());
        if (length() >= LONGEST) finish(r, true);
      }, 250);
      r.ondataavailable = (e) => pieces.push(e.data);
      r.onstop = () => {
        clearInterval(clock);
        for (const track of sound.getTracks()) track.stop();
        recorder.current = null;
        if (!here.current) return;
        setSeconds(null);
        if (!kept.has(r) || !pieces.length) return;
        const at = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }).replace(':', '.');
        onDone(new File(pieces, `Voice note ${at}.${ending}`), Math.min(LONGEST, Math.max(1, length())));
      };
      recorder.current = r;
      r.start();
      setSeconds(0);
      // They went elsewhere while the browser was still asking.
      if (!here.current) finish(r, false);
    } catch (e) {
      const refused = e instanceof DOMException && e.name === 'NotAllowedError';
      setError(new Error(refused ? 'SpotWork may not use your microphone. Allow it in the settings of your browser, then try again.' : 'No microphone could be used.'));
    } finally {
      setStarting(false);
    }
  };
  return { seconds, starting, error, start, done: () => finish(recorder.current, true), cancel: () => finish(recorder.current, false) };
}

const kept = new WeakSet<MediaRecorder>();
function finish(r: MediaRecorder | null, keep: boolean) {
  if (!r || r.state === 'inactive') return;
  if (keep) kept.add(r);
  r.stop();
}

export function RecordButton({ recorder: r, disabled }: { recorder: ReturnType<typeof useRecorder>; disabled?: boolean }) {
  return (
    <Button variant="ghost" size="icon" aria-label="Record a voice note" busy={r.starting} disabled={disabled} onClick={() => void r.start()}>
      <Mic />
    </Button>
  );
}

export function Recording({ recorder: r }: { recorder: ReturnType<typeof useRecorder> }) {
  if (r.seconds === null) return <FormError error={r.error} />;
  return (
    <div role="group" aria-label="Voice note" className="flex flex-wrap items-center gap-2 rounded-md bg-bad-soft px-3 py-2">
      <p className="flex flex-1 items-center gap-2 font-medium text-bad">
        <span aria-hidden className="size-2.5 rounded-full bg-bad motion-safe:animate-pulse" />
        <span role="status">Recording</span>
        <span className="tabular-nums">{formatLength(r.seconds)}</span>
      </p>
      <Button size="sm" variant="ghost" onClick={r.cancel}>
        Discard recording
      </Button>
      <Button size="sm" onClick={r.done}>
        Done
      </Button>
    </div>
  );
}
