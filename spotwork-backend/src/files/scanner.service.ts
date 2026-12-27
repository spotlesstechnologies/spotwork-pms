import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { createReadStream } from 'node:fs';
import { connect } from 'node:net';
import { AppError } from '../common/errors.js';
import { ENV, type Env } from '../config/env.js';

const PATIENCE = 60_000;

/** Asks ClamAV about each file before it is kept. Production does not start without it. */
@Injectable()
export class ScannerService {
  private readonly logger = new Logger('Scanner');

  constructor(@Inject(ENV) private readonly env: Env) {}

  /** False when this installation has no scanner. Throws when the file must not be kept. */
  async check(path: string): Promise<boolean> {
    if (!this.env.CLAMAV_HOST) return false;
    let answer: string;
    try {
      answer = await this.ask(path);
    } catch (error) {
      this.logger.error(error);
      answer = '';
    }
    if (answer.endsWith(' FOUND')) {
      this.logger.warn(`Refused a file: ${answer}`);
      throw new AppError(HttpStatus.UNPROCESSABLE_ENTITY, 'FILE_INFECTED', 'This file contains a virus or other harmful code, so it was not kept.');
    }
    // Anything but a clear yes means no.
    if (answer !== 'stream: OK') {
      if (answer) this.logger.error(`ClamAV answered: ${answer}`);
      throw new AppError(HttpStatus.SERVICE_UNAVAILABLE, 'SCANNER_DOWN', 'Files cannot be checked for viruses just now. Try again in a few minutes.');
    }
    return true;
  }

  /** clamd's INSTREAM: pieces with their length before them, and an empty one at the end. */
  private ask(path: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const socket = connect(this.env.CLAMAV_PORT, this.env.CLAMAV_HOST);
      const parts: Buffer[] = [];
      let finished = false;
      const end = (error?: Error) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        socket.destroy();
        const answer = Buffer.concat(parts).toString().replace(/\0/g, '').trim();
        // It may answer, and hang up, before it has been sent everything.
        if (error && !answer) reject(error);
        else resolve(answer);
      };
      const timer = setTimeout(() => end(new Error('ClamAV did not answer in time')), PATIENCE);
      socket.on('data', (d) => parts.push(d));
      socket.on('end', () => end());
      socket.on('close', () => end());
      socket.on('error', end);
      socket.on('connect', () => void send().catch(end));
      const send = async () => {
        const write = (data: Buffer | string) =>
          new Promise<void>((done, failed) => {
            socket.write(data, (e) => (e ? failed(e) : done()));
          });
        await write('zINSTREAM\0');
        for await (const piece of createReadStream(path) as AsyncIterable<Buffer>) {
          const length = Buffer.alloc(4);
          length.writeUInt32BE(piece.length);
          await write(length);
          await write(piece);
        }
        await write(Buffer.alloc(4));
      };
    });
  }
}
