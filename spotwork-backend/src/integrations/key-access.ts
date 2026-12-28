/** What a program with a key may use, whatever its person may do. Anything not named is closed, new modules included. */
const READ = /^\/api\/v1\/(projects|tasks|knowledge|calendar|events|organisations|departments|teams)(\/|$)/;
const WRITE = /^\/api\/v1\/(projects|tasks|knowledge|events)(\/|$)/;

export const KEY_START = 'sw_';
export function keyMayUse(readOnly: boolean, method: string, path: string): boolean {
  // An address written in an unusual way is not worth guessing about.
  if (/%|\/\/|\/\.|\\/.test(path)) return false;
  const p = path.toLowerCase();
  return method === 'GET' ? READ.test(p) : !readOnly && WRITE.test(p);
}
