import { afterEach, expect, it, vi } from 'vitest';
import { PlaybackGuard } from '../src/features/media/PlaybackGuard';
import { VoiceActivity } from '../src/features/media/voiceActivity';
import { ConversationCapture } from '../src/features/media/ConversationCapture';

afterEach(() => vi.unstubAllGlobals());

it('持续噪声、短脉冲和模拟人声在播报期间都不能抢占回答或提交，播报结束后自动收音', () => {
  let now = 0;
  const guard = new PlaybackGuard(() => now),
    start = vi.fn(),
    end = vi.fn();
  const vad = new VoiceActivity(16000, start, end, { canCapture: () => !guard.blocked, onPause: vi.fn() });
  vad.enabled = true;
  guard.start();
  for (let i = 0; i < 100; i++) vad.push(new Float32Array(1600).fill(i % 3 === 0 ? 0.8 : 0.1));
  expect(start).not.toHaveBeenCalled();
  expect(end).not.toHaveBeenCalled();
  expect(vad.snapshot(true)).toBeNull();
  guard.finish();
  now = 119;
  vad.push(new Float32Array(1600).fill(0.2));
  expect(start).not.toHaveBeenCalled();
  now = 121;
  for (let i = 0; i < 10; i++) vad.push(new Float32Array(1600).fill(0.1));
  expect(start).toHaveBeenCalledOnce();
  expect(vad.flush(true)).toBe(true);
  expect(end).toHaveBeenCalledOnce();
  expect(end.mock.calls[0][0].durationMs).toBeLessThan(1500);
});

function captureFixture() {
  vi.stubGlobal('window', { location: { origin: 'http://localhost' } });
  const ended = vi.fn(),
    sources: Array<{
      onended: null | (() => void);
      start: ReturnType<typeof vi.fn>;
      stop: ReturnType<typeof vi.fn>;
      disconnect: ReturnType<typeof vi.fn>;
    }> = [];
  let clock = 0;
  const context = {
    get currentTime() {
      return clock;
    },
    destination: {},
    close: vi.fn(),
    createBuffer: (_: number, size: number, rate: number) => ({
      duration: size / rate,
      getChannelData: () => new Float32Array(size),
    }),
    createBufferSource: () => {
      const source = {
        buffer: null,
        onended: null,
        start: vi.fn(),
        stop: vi.fn(),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      sources.push(source);
      return source;
    },
    decodeAudioData: async () => ({ duration: 2 }),
  };
  const capture = new ConversationCapture('synthetic', 'interview', 'VOICE', {
    onSpeechStart() {},
    onUtterance() {},
    onQuestionEnded: ended,
    onError() {},
    onCaptureEnded() {},
  });
  Object.assign(capture, { context, mixed: {} });
  const guard = (capture as unknown as { playbackGuard: PlaybackGuard }).playbackGuard;
  return {
    capture,
    ended,
    sources,
    guard,
    setClock: (value: number) => {
      clock = value;
    },
  };
}

it('流式播放增加首包缓冲，后续正常抖动的分片连续排程，实际播放完才交出回答权', () => {
  const t = captureFixture();
  t.capture.beginAudioStream();
  const pcm = btoa(String.fromCharCode(...new Uint8Array(4800)));
  t.capture.appendAudio(pcm, 24000);
  t.setClock(0.15);
  t.capture.appendAudio(pcm, 24000);
  expect(t.sources[0].start).toHaveBeenCalledWith(0.24);
  expect(t.sources[1].start.mock.calls[0][0]).toBeCloseTo(0.34, 6);
  t.sources[0].onended?.();
  expect(t.ended).not.toHaveBeenCalled();
  expect(t.guard.blocked).toBe(true);
  t.capture.finishAudioStream();
  expect(t.ended).not.toHaveBeenCalled();
  t.sources[1].onended?.();
  expect(t.ended).toHaveBeenCalledOnce();
  t.capture.dispose();
});

it('旧完整语音的迟到回调不能关闭新题目的保护，显式停止可以立即作答', async () => {
  const t = captureFixture();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(2) })),
  );
  await t.capture.playQuestion('/one');
  const oldEnded = t.sources[0].onended;
  await t.capture.playQuestion('/two');
  oldEnded?.();
  expect(t.ended).not.toHaveBeenCalled();
  expect(t.guard.blocked).toBe(true);
  t.capture.interrupt();
  expect(t.guard.blocked).toBe(false);
  t.capture.dispose();
});

it('语音下载失败解除播报保护，用户仍可作答', async () => {
  const t = captureFixture();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new Error('synthetic network error');
    }),
  );
  await expect(t.capture.playQuestion('/failed')).rejects.toThrow('synthetic network error');
  expect(t.guard.blocked).toBe(false);
  t.capture.dispose();
});
