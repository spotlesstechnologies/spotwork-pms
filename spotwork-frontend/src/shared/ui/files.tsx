'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { Download, File as FileIcon, FileText, Image as ImageIcon, Mic, Paperclip, Play, X } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { download } from '../lib/api';
import { cn } from '../lib/cn';
import { formatLength, formatSize, fullName, plural } from '../lib/format';
import { removeUpload, sendUpload, type StoredFile, useUploadsOf } from '../lib/uploads';
import { Dialog, DialogActions } from './dialog';
import { FormError } from './form';
import { Button } from './primitives';

const contents = (f: StoredFile) => download(`/files/${f.id}/content`);
/** Larger pictures are opened by choice, not fetched by scrolling past. */
const SHOWN_BY_ITSELF = 10 * 1024 * 1024;

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
const useSave = () => useMutation({ mutationFn: async (f: StoredFile) => save(await contents(f), f.name) });

const Kind = ({ mime }: { mime: string }) => {
  const Icon = mime.startsWith('image/') ? ImageIcon : mime.startsWith('audio/') ? Mic : mime === 'application/pdf' ? FileText : FileIcon;
  return <Icon aria-hidden className="size-5 shrink-0 text-muted" />;
};
const about = (f: StoredFile) => [f.seconds ? formatLength(f.seconds) : '', formatSize(f.size), f.scanned ? '' : 'not checked for viruses'].filter(Boolean).join(', ');

/** `name` when it is known by another name than the one it was sent with. */
export function DownloadButton({ file, name = file.name, label = `Download ${name}`, children }: { file: StoredFile; name?: string; label?: string; children?: ReactNode }) {
  const saving = useMutation({ mutationFn: async () => save(await contents(file), name) });
  return (
    <span className="inline-grid justify-items-start gap-1">
      <Button variant={children ? 'primary' : 'ghost'} size={children ? 'md' : 'sm'} aria-label={children ? undefined : label} busy={saving.isPending} onClick={() => saving.mutate()}>
        <Download aria-hidden /> {children}
      </Button>
      <FormError error={saving.error} />
    </span>
  );
}
export const FileKind = ({ mime }: { mime: string }) => <Kind mime={mime} />;

/** Files that belong to something, each to download. */
export function FileList({ files, label, canRemove, onRemove, removing }: {
  files: StoredFile[];
  label: string;
  canRemove?: (file: StoredFile) => boolean;
  onRemove?: (file: StoredFile) => void;
  removing?: boolean;
}) {
  const saving = useSave();
  return (
    <>
      <FormError error={saving.error} />
      <ul aria-label={label} className="divide-y divide-line">
        {files.map((f) => (
          <li key={f.id} className="flex items-center gap-3 px-5 py-3">
            <Kind mime={f.mime} />
            <div className="min-w-0 flex-1">
              <p className="font-medium break-words">{f.name}</p>
              <p className="text-sm text-muted">
                {about(f)}
                {f.uploadedBy ? `. Added by ${fullName(f.uploadedBy)}` : ''}
              </p>
            </div>
            <Button variant="ghost" size="sm" aria-label={`Download ${f.name}`} busy={saving.isPending && saving.variables.id === f.id} onClick={() => saving.mutate(f)}>
              <Download aria-hidden />
            </Button>
            {onRemove && (canRemove?.(f) ?? true) ? (
              <Button variant="ghost" size="sm" aria-label={`Remove ${f.name}`} disabled={removing} onClick={() => onRemove(f)}>
                <X aria-hidden />
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
}

/** One file on its own, with where it belongs. */
export function FileCard({ file: f, children }: { file: StoredFile; children: ReactNode }) {
  const saving = useSave();
  return (
    <article className="flex min-w-0 flex-col rounded-lg border border-line bg-surface p-4 shadow-card">
      <span className="flex size-10 items-center justify-center rounded-lg bg-primary-soft [&_svg]:text-primary dark:[&_svg]:text-ink">
        <Kind mime={f.mime} />
      </span>
      <h2 className="mt-3 text-sm font-semibold break-words">{f.name}</h2>
      <div className="mt-1 mb-3.5 grid gap-0.5 text-xs text-muted">
        {children}
        <p>
          {about(f)}
          {f.uploadedBy ? `. Added by ${fullName(f.uploadedBy)}` : ''}
        </p>
      </div>
      <Button variant="secondary" size="sm" className="mt-auto self-start" busy={saving.isPending} onClick={() => saving.mutate(f)}>
        <Download aria-hidden /> Download<span className="sr-only"> {f.name}</span>
      </Button>
      <FormError error={saving.error} />
    </article>
  );
}

/** Files sent with a message: pictures are shown, voice notes play, the rest can be downloaded. */
export function Attachments({ files }: { files: StoredFile[] }) {
  if (!files.length) return null;
  return (
    <ul aria-label="Files" className="mt-1 flex max-w-xl flex-wrap gap-2">
      {files.map((f) => (
        <li key={f.id} className="max-w-full min-w-0">
          {f.mime.startsWith('image/') && f.size <= SHOWN_BY_ITSELF ? <Picture file={f} /> : f.seconds ? <VoiceNote file={f} /> : <Card file={f} />}
        </li>
      ))}
    </ul>
  );
}

function Card({ file: f }: { file: StoredFile }) {
  const saving = useSave();
  return (
    <>
      <button type="button" onClick={() => saving.mutate(f)} aria-busy={saving.isPending || undefined} disabled={saving.isPending} className="flex max-w-full items-center gap-3 rounded-md border border-line bg-surface px-3 py-2 text-left hover:bg-sunken">
        <Kind mime={f.mime} />
        <span className="min-w-0">
          <span className="block truncate font-medium">{f.name}</span>
          <span className="block text-sm text-muted">Download, {about(f)}</span>
        </span>
      </button>
      <FormError error={saving.error} />
    </>
  );
}

const useContents = (file: StoredFile, enabled: boolean) =>
  useQuery({ queryKey: ['file', file.id], queryFn: () => contents(file), enabled, staleTime: Infinity, gcTime: 5 * 60_000 });

/** Gives an element these contents for as long as it is on the page. */
function useSource(blob: Blob | undefined) {
  return useCallback(
    (el: HTMLImageElement | HTMLAudioElement | null) => {
      if (!el || !blob) return;
      const url = URL.createObjectURL(blob);
      el.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [blob],
  );
}

/** The space is kept from the start, so that a conversation does not jump as pictures arrive. */
function Picture({ file: f }: { file: StoredFile }) {
  const frame = useRef<HTMLButtonElement>(null);
  const [near, setNear] = useState(false);
  const [open, setOpen] = useState(false);
  const image = useContents(f, near);
  const source = useSource(image.data);
  const large = useSource(image.data);
  useEffect(() => {
    const watcher = new IntersectionObserver((seen) => seen.some((s) => s.isIntersecting) && setNear(true), { rootMargin: '400px' });
    if (frame.current) watcher.observe(frame.current);
    return () => watcher.disconnect();
  }, []);
  if (image.isError) return <Card file={f} />;
  return (
    <>
      <button ref={frame} type="button" aria-label={`Open ${f.name}`} onClick={() => setOpen(true)} className="flex h-48 min-w-24 max-w-full items-center justify-center overflow-hidden rounded-md border border-line bg-sunken">
        {image.data ? <img ref={source} alt={f.name} className="max-h-full max-w-full object-contain" /> : <span className="px-3 text-sm text-muted">Loading picture</span>}
      </button>
      <Dialog open={open} onOpenChange={setOpen} title={f.name} description={about(f)}>
        {image.data ? <img ref={large} alt={f.name} className="mx-auto max-h-[65dvh] max-w-full" /> : null}
        <DialogActions>
          <Button variant="secondary" disabled={!image.data} onClick={() => image.data && save(image.data, f.name)}>
            <Download aria-hidden /> Download
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

function VoiceNote({ file: f }: { file: StoredFile }) {
  const [wanted, setWanted] = useState(false);
  const sound = useContents(f, wanted);
  const source = useSource(sound.data);
  const length = formatLength(f.seconds ?? 0);
  if (sound.isError) return <Card file={f} />;
  return sound.data ? (
    <div className="flex flex-wrap items-center gap-2">
      <audio ref={source} controls autoPlay aria-label={`Voice note, ${length}`} className="h-10 max-w-full" />
      <span className="text-sm text-muted">{length}</span>
    </div>
  ) : (
    <Button variant="secondary" busy={wanted} onClick={() => setWanted(true)}>
      <Play aria-hidden /> Play voice note, {length}
    </Button>
  );
}

/** What is being sent, with its progress, and what could not be. */
export function Uploads({ name, className }: { name: string; className?: string }) {
  const { items, ready } = useUploadsOf(name);
  return (
    <>
      <p role="status" className="sr-only">
        {ready.length ? `${plural(ready.length, 'file')} ready` : ''}
      </p>
      {items.length ? (
        <ul aria-label="Files to add" className={cn('grid gap-2', className)}>
          {items.map((u) => (
            <li key={u.id} className="flex items-center gap-3 rounded-md border border-line px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{u.file.name}</p>
                {u.error ? (
                  <p role="alert" className="text-sm text-bad">
                    {u.error}
                  </p>
                ) : u.done ? (
                  <p className="text-sm text-muted">{about(u.done)}</p>
                ) : u.progress < 1 ? (
                  <progress aria-label={`Sending ${u.file.name}`} value={u.progress} className="block h-1.5 w-full accent-primary" />
                ) : (
                  <p className="text-sm text-muted">Checking the file</p>
                )}
              </div>
              {u.error && u.retry ? (
                <Button size="sm" variant="secondary" onClick={() => void sendUpload(name, u)}>
                  Try again
                </Button>
              ) : null}
              <Button size="sm" variant="ghost" aria-label={`Leave out ${u.file.name}`} onClick={() => removeUpload(name, u.id)}>
                <X aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

/** Opens the computer's own window for choosing files. */
export function FileButton({ onFiles, label, compact, disabled }: { onFiles: (files: File[]) => void; label: string; compact?: boolean; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        aria-label={label}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          // So that the same file can be chosen again.
          e.target.value = '';
          if (files.length) onFiles(files);
        }}
      />
      <Button variant={compact ? 'ghost' : 'secondary'} size={compact ? 'icon' : 'sm'} aria-label={compact ? label : undefined} disabled={disabled} onClick={() => input.current?.click()}>
        <Paperclip aria-hidden /> {compact ? null : label}
      </Button>
    </>
  );
}

const carriesFiles = (e: { dataTransfer: DataTransfer | null }) => Boolean(e.dataTransfer?.types.includes('Files'));

/** Takes files dropped anywhere on what is inside it. Choosing them with a button must always be possible too. */
export function DropArea({ onFiles, children, className }: { onFiles: (files: File[]) => void; children: ReactNode; className?: string }) {
  const [over, setOver] = useState(false);
  useEffect(() => {
    // A file dropped beside it would otherwise open in place of SpotWork, and lose what was being written.
    const hold = (e: DragEvent) => carriesFiles(e) && e.preventDefault();
    window.addEventListener('dragover', hold);
    window.addEventListener('drop', hold);
    return () => {
      window.removeEventListener('dragover', hold);
      window.removeEventListener('drop', hold);
    };
  }, []);
  return (
    <div
      className={cn('relative', className)}
      onDragOver={(e) => {
        if (!carriesFiles(e)) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        setOver(false);
        const files = [...e.dataTransfer.files];
        if (!files.length) return;
        e.preventDefault();
        onFiles(files);
      }}
    >
      {children}
      {over ? <p className="pointer-events-none absolute inset-2 z-10 flex items-center justify-center rounded-lg border-2 border-dashed border-primary bg-surface/90 font-semibold">Drop files to add them</p> : null}
    </div>
  );
}
