import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/shared/lib/api';
import { createSaver } from './saver';

type Text = { title: string; content: string };

describe('saver', () => {
  it('sends changes together after a pause, from the version it knows', async () => {
    vi.useFakeTimers();
    const send = vi.fn((version: number) => Promise.resolve({ version: version + 1 }));
    const s = createSaver<Text>(3, send, 100);
    s.change({ title: 'A' });
    s.change({ content: 'B' });
    s.change({ title: 'C' });
    expect(s.status.getState().state).toBe('waiting');
    await vi.advanceTimersByTimeAsync(100);
    expect(send.mock.calls).toEqual([[3, { title: 'C', content: 'B' }]]);
    expect(s.status.getState()).toMatchObject({ state: 'saved', version: 4 });
    vi.useRealTimers();
  });

  it('sends one after another, never two at once', async () => {
    let open: (v: { version: number }) => void = () => undefined;
    const send = vi.fn(() => new Promise<{ version: number }>((done) => (open = done)));
    const s = createSaver<Text>(1, send, 0);
    s.change({ title: 'A' });
    const all = s.flush();
    s.change({ title: 'B' });
    void s.flush();
    expect(send).toHaveBeenCalledTimes(1);
    open({ version: 2 });
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    expect(send).toHaveBeenLastCalledWith(2, { title: 'B' });
    open({ version: 3 });
    expect(await all).toBe(true);
  });

  it('keeps what was written after a fault, and stops when someone else was first', async () => {
    const send = vi.fn<(v: number, c: Partial<Text>) => Promise<{ version: number }>>().mockRejectedValueOnce(new ApiError(0, 'UNREACHABLE', 'x'));
    const s = createSaver<Text>(1, send, 0);
    s.change({ title: 'A' });
    expect(await s.flush()).toBe(false);
    expect(s.status.getState().state).toBe('failed');
    send.mockRejectedValueOnce(new ApiError(409, 'CHANGED_MEANWHILE', 'x'));
    s.change({ content: 'B' });
    expect(await s.flush()).toBe(false);
    expect(send).toHaveBeenLastCalledWith(1, { title: 'A', content: 'B' });
    expect(s.status.getState().state).toBe('conflict');
    await s.flush();
    expect(send).toHaveBeenCalledTimes(2);
  });
});
