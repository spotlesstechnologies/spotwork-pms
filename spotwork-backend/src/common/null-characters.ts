import type { NextFunction, Request, Response } from 'express';
import { badRequest } from './errors.js';

const NULL = '\u0000';

function holdsNull(value: unknown): boolean {
  // A list of its own, not recursion: a body may be nested deeper than the stack allows.
  const left = [value];
  while (left.length) {
    const next = left.pop();
    if (typeof next === 'string') {
      if (next.includes(NULL)) return true;
    } else if (next && typeof next === 'object' && !Buffer.isBuffer(next)) {
      for (const [key, inner] of Object.entries(next)) left.push(key, inner);
    }
  }
  return false;
}

/** An upload takes such characters out of the name of the file itself, and keeps the file. */
const isUpload = (req: Request) => req.method === 'POST' && req.path === '/api/v1/files';

/** PostgreSQL cannot keep a null character in text, and would fail on it. Nobody types one, so it is refused at the door. */
export function refuseNullCharacters(req: Request, _res: Response, next: NextFunction) {
  const found = !isUpload(req) && (/%00/.test(req.url) || holdsNull(req.body));
  next(found ? badRequest('INVALID_CHARACTER', 'The text holds a character that cannot be saved. Remove it and try again.') : undefined);
}
