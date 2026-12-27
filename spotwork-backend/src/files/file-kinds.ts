/** Files a computer runs rather than opens. Someone who opens one by mistake hands it their computer. */
const RUNS = new Set(
  'ade adp apk appx app bat cab chm cmd com cpl dll dmg exe gadget hta inf iso jar js jse lnk msc msi msix msp mst ocx pif ps1 psm1 reg scf scr sct sh sys url vb vbe vbs vhd vhdx ws wsc wsf wsh xll'.split(' '),
);
export const mayBeKept = (name: string) => !RUNS.has(extension(name));
const extension = (name: string) => /\.([^.]+)$/.exec(name.trim())?.[1]?.toLowerCase() ?? '';

/** A name safe to show and to save under. Characters that reverse text could make "cod.exe" read as "exe.doc". */
export function cleanName(name: string): string {
  const base = name.normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '').split(/[/\\]/).at(-1)!.replace(/[<>:"|?*]/g, '_').replace(/[. ]+$/, '').trim();
  if (base.length <= 150) return base || 'file';
  const end = extension(base).slice(0, 12);
  return end ? `${base.slice(0, 149 - end.length)}.${end}` : base.slice(0, 150);
}

const at = (b: Buffer, offset: number, text: string) => b.subarray(offset, offset + text.length).toString('latin1') === text;
const KINDS: [mime: string, test: (b: Buffer) => boolean][] = [
  ['image/png', (b) => at(b, 0, '\x89PNG\r\n\x1a\n')],
  ['image/jpeg', (b) => at(b, 0, '\xff\xd8\xff')],
  ['image/gif', (b) => at(b, 0, 'GIF87a') || at(b, 0, 'GIF89a')],
  ['image/webp', (b) => at(b, 0, 'RIFF') && at(b, 8, 'WEBP')],
  ['audio/webm', (b) => at(b, 0, '\x1a\x45\xdf\xa3')],
  ['audio/ogg', (b) => at(b, 0, 'OggS')],
  ['audio/mp4', (b) => at(b, 4, 'ftyp')],
  ['application/pdf', (b) => at(b, 0, '%PDF-')],
];

/**
 * Judged by what is inside, never by its name or what the browser says. Only
 * these are ever shown in a page, and none of them can carry a script there.
 * Films look the same as sound at the start, so only voice notes count as sound.
 */
export function kindOf(start: Buffer, voice: boolean): string {
  const mime = KINDS.find(([, test]) => test(start))?.[0] ?? 'application/octet-stream';
  return mime.startsWith('audio/') && !voice ? 'application/octet-stream' : mime;
}
