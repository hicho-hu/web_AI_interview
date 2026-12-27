import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({
  token: 'owner-token',
  sockets: [] as Array<{
    caption: (t: string) => void;
    unavailable: () => void;
    push: ReturnType<typeof vi.fn>;
    finish: ReturnType<typeof vi.fn>;
    dispose: ReturnType<typeof vi.fn>;
    args: unknown[];
  }>,
}));
vi.mock('../src/stores/session', () => ({ useSession: { getState: () => ({ token: state.token }) } }));
vi.mock('../src/features/media/liveTransport', () => ({
  LiveTranscription: class {
    push = vi.fn();
    finish = vi.fn(async () => ({ text: '完整的实时回答。' }));
    dispose = vi.fn();
    constructor(...args: unknown[]) {
      state.sockets.push({
        caption: args[2] as (t: string) => void,
        unavailable: args[3] as () => void,
        push: this.push,
        finish: this.finish,
        dispose: this.dispose,
        args,
      });
    }
  },
}));
import { PracticeCaptions } from '../src/features/media/PracticeCaptions';
let nodes: Array<{ port: { onmessage: ((e: { data: Float32Array }) => void) | null } }>;
let contexts: Array<{ close: ReturnType<typeof vi.fn> }>;
const flush = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};
beforeEach(() => {
  state.token = 'owner-token';
  state.sockets.length = 0;
  nodes = [];
  contexts = [];
  vi.stubGlobal(
    'AudioContext',
    class {
      sampleRate = 48000;
      state = 'running';
      destination = {};
      audioWorklet = { addModule: vi.fn(async () => {}) };
      close = vi.fn(async () => {});
      resume = vi.fn(async () => {});
      constructor() {
        contexts.push(this);
      }
      createMediaStreamSource() {
        return { connect: vi.fn(), disconnect: vi.fn() };
      }
      createGain() {
        return { gain: { value: 1 }, connect: vi.fn() };
      }
    },
  );
  vi.stubGlobal(
    'AudioWorkletNode',
    class {
      port = { onmessage: null };
      connect = vi.fn();
      disconnect = vi.fn();
      constructor() {
        nodes.push(this);
      }
    },
  );
});
afterEach(() => vi.unstubAllGlobals());
describe('practice live captions', () => {
  it('shows incremental text while recording and streams resampled PCM to practice socket', async () => {
    const caption = vi.fn(),
      unavailable = vi.fn();
    const c = new PracticeCaptions({} as MediaStream, 'session', 2, caption, unavailable);
    await flush();
    const s = state.sockets[0];
    expect(s.args[1]).toBe('2');
    expect(s.args[6]).toEqual({
      path: '/question-practice/sessions/session/live-transcription',
      protocol: 1,
    });
    nodes[0].port.onmessage?.({ data: new Float32Array(4800).fill(0.2) });
    expect(s.push.mock.calls[0][0].byteLength).toBe(3200);
    s.caption('我负责设计');
    expect(caption).toHaveBeenCalledWith('我负责设计');
    expect(s.finish).not.toHaveBeenCalled();
    expect(await c.finish()).toBe('完整的实时回答。');
    expect(contexts[0].close).toHaveBeenCalled();
  });
  it('cancelled or switched accounts cannot receive late text or final results', async () => {
    const caption = vi.fn();
    const c = new PracticeCaptions({} as MediaStream, 'session', 1, caption, vi.fn());
    await flush();
    state.token = 'new-owner';
    state.sockets[0].caption('不应显示');
    expect(caption).not.toHaveBeenCalled();
    expect(await c.finish()).toBeNull();
    const other = new PracticeCaptions({} as MediaStream, 'session', 1, caption, vi.fn());
    await flush();
    other.dispose();
    state.sockets[1].caption('过期回调');
    expect(caption).not.toHaveBeenCalled();
  });
  it('unavailable ASR returns no final text so normal recording recognition can recover', async () => {
    const unavailable = vi.fn();
    const c = new PracticeCaptions({} as MediaStream, 'session', 1, vi.fn(), unavailable);
    await flush();
    state.sockets[0].unavailable();
    expect(unavailable).toHaveBeenCalledOnce();
    state.sockets[0].finish.mockResolvedValue(null);
    expect(await c.finish()).toBeNull();
  });
  it('unsupported audio worklets fail without blocking the existing recorder', async () => {
    vi.stubGlobal(
      'AudioContext',
      class {
        constructor() {
          throw new Error('unsupported');
        }
      },
    );
    const unavailable = vi.fn();
    const c = new PracticeCaptions({} as MediaStream, 'session', 1, vi.fn(), unavailable);
    await flush();
    expect(unavailable).toHaveBeenCalledOnce();
    expect(await c.finish()).toBeNull();
  });
});
