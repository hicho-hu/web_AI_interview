import { describe, expect, it, vi } from 'vitest';
import { InterviewTurnManager, type BoundaryVerdict } from '../src/features/media/InterviewTurnManager';
import { VoiceActivity } from '../src/features/media/voiceActivity';

const settled = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};

describe('实时面试轮次控制', () => {
  it('声学静音仅触发语义候选，长时间思考也不会独自交卷', () => {
    const ended = vi.fn(),
      pause = vi.fn();
    const vad = new VoiceActivity(16000, vi.fn(), ended, { onPause: pause });
    vad.enabled = true;
    for (let i = 0; i < 10; i++) vad.push(new Float32Array(1600).fill(0.1));
    for (let i = 0; i < 80; i++) vad.push(new Float32Array(1600));
    expect(pause).toHaveBeenCalled();
    expect(ended).not.toHaveBeenCalled();
    expect(vad.active).toBe(true);
  });
  it('完整语义与稳定ASR结果同时满足后才提交一次', async () => {
    const done = vi.fn();
    const manager = new InterviewTurnManager(
      async (body) => ({ revision: body.revision, available: true, complete: true, wait_ms: 1200 }),
      done,
    );
    manager.caption('我通过增加索引降低了查询耗时。', false);
    manager.pause(5000);
    await settled();
    expect(done).not.toHaveBeenCalled();
    manager.caption('我通过增加索引降低了查询耗时。', true);
    manager.pause(1200);
    await settled();
    expect(done).toHaveBeenCalledOnce();
    manager.pause(8000);
    expect(done).toHaveBeenCalledOnce();
  });
  it('停留在原因、列举或思考过程时保留回答权', async () => {
    const done = vi.fn(),
      check = vi.fn(async (body) => ({
        revision: body.revision,
        available: true,
        complete: false,
        wait_ms: 1200,
      }));
    const manager = new InterviewTurnManager(check, done);
    manager.caption('主要有三个原因，第二是……');
    manager.pause(2000);
    await settled();
    manager.pause(30000);
    expect(done).not.toHaveBeenCalled();
    expect(check).toHaveBeenCalledOnce();
  });
  it('重新开口后，迟到的完成判断和过期的预测都不能接管对话', async () => {
    let resolve!: (value: BoundaryVerdict) => void;
    const done = vi.fn();
    const manager = new InterviewTurnManager(
      () =>
        new Promise((finish) => {
          resolve = finish;
        }),
      done,
    );
    manager.caption('我负责了一个项目。');
    manager.pause(1500);
    await settled();
    manager.activity();
    manager.resume();
    resolve({ revision: 1, available: true, complete: true, wait_ms: 800 });
    await settled();
    manager.prediction('我负责了一个项目。', { revision: 1, available: true, complete: true, wait_ms: 800 });
    manager.pause(8000);
    expect(done).not.toHaveBeenCalled();
  });
  it('预分析结果提前到达时仍等待实际发声停止', () => {
    const done = vi.fn(),
      manager = new InterviewTurnManager(async () => null, done);
    manager.caption('以上就是优化方案。');
    manager.prediction('以上就是优化方案。', { revision: 1, available: true, complete: true, wait_ms: 800 });
    expect(done).not.toHaveBeenCalled();
    manager.pause(700);
    expect(done).not.toHaveBeenCalled();
    manager.pause(850);
    expect(done).toHaveBeenCalledOnce();
  });
  it('继续思考使既有完成预测失效，直到新的回答内容出现', async () => {
    const done = vi.fn(),
      manager = new InterviewTurnManager(
        async (body) => ({ revision: body.revision, available: true, complete: true, wait_ms: 400 }),
        done,
      );
    manager.caption('我想介绍我的项目背景。');
    manager.hold();
    manager.pause(30000);
    await settled();
    expect(done).not.toHaveBeenCalled();
    manager.resume();
    manager.caption('我回答完了。');
    manager.pause(500);
    await settled();
    expect(done).toHaveBeenCalledOnce();
  });
  it('模型超时或识别暂不可用时保留录音，不把异常解释为说完', async () => {
    const done = vi.fn(),
      state = vi.fn(),
      manager = new InterviewTurnManager(
        async () => {
          throw new Error('synthetic timeout');
        },
        done,
        state,
      );
    manager.caption('我需要继续说明这个问题。');
    manager.pause(5000);
    await settled();
    expect(done).not.toHaveBeenCalled();
    expect(state).toHaveBeenCalledWith('unavailable');
    manager.dispose();
    manager.pause(30000);
    expect(done).not.toHaveBeenCalled();
  });
});
