/** Hands a file to the browser to keep. */
export function saveFile(file: Blob, name: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
/** Letters, digits, spaces and dashes only, which every computer accepts in the name of a file. */
export const fileName = (title: string, extension: string) => `${title.replace(/[^\p{L}\p{N} -]/gu, '').trim() || 'Report'}.${extension}`;
