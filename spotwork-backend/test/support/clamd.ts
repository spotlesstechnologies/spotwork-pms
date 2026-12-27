import { type AddressInfo, createServer } from 'node:net';

/** Stands for a virus. A real sample would be removed by the virus guard of whoever runs the tests. */
export const VIRUS = 'spotwork-pretend-virus';

/** Speaks clamd's INSTREAM and knows that one virus. `state.answer` replaces what it says. */
export async function fakeClamd() {
  const state = { answer: null as string | null, received: [] as Buffer[] };
  const server = createServer((socket) => {
    const command = 'zINSTREAM\0';
    let data = Buffer.alloc(0);
    socket.on('error', () => {});
    socket.on('data', (piece) => {
      data = Buffer.concat([data, piece]);
      if (data.length < command.length) return;
      if (data.subarray(0, command.length).toString() !== command) {
        socket.end('UNKNOWN COMMAND\0');
        return;
      }
      const parts: Buffer[] = [];
      for (let at = command.length; data.length >= at + 4; ) {
        const length = data.readUInt32BE(at);
        if (!length) {
          const file = Buffer.concat(parts);
          state.received.push(file);
          socket.end(`${state.answer ?? (file.includes(VIRUS) ? 'stream: Pretend.Virus FOUND' : 'stream: OK')}\0`);
          return;
        }
        if (data.length < at + 4 + length) return;
        parts.push(data.subarray(at + 4, at + 4 + length));
        at += 4 + length;
      }
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return { port: String((server.address() as AddressInfo).port), state, close: () => new Promise((done) => server.close(done)) };
}
