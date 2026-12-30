import { describe, expect, it, vi } from 'vitest';
import { InterviewTurnManager, type BoundaryVerdict } from '../src/features/media/InterviewTurnManager';
import { VoiceActivity } from '../src/features/media/voiceActivity';

const settled = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};

describe('实时面试轮次控制', () => {
  it('长回答只发送末尾6000字判断结束，完整累计转写保持不变', async () => {
    const text = '项目背景与实施过程。'.repeat(1000) + '最终通过压测验证，延迟降低了百分之四十。';
    const check = vi.fn(async body => ({revision:body.revision,available:true,complete:true,wait_ms:1200}));
    const done = vi.fn(), manager = new InterviewTurnManager(check, done);
    manager.caption(text, true);manager.pause(1500);await settled();
    expect(check).toHaveBeenCalledOnce();
    expect(check.mock.calls[0][0].transcript.length).toBe(6000);
    expect(check.mock.calls[0][0].transcript.endsWith('百分之四十。')).toBe(true);
    expect(done).toHaveBeenCalledOnce();
  });
  it('初次未结束判断会在更长静音后复检，并只自动提交一次', async () => {
    let calls=0;const done=vi.fn();
    const manager=new InterviewTurnManager(async body=>({revision:body.revision,available:true,complete:++calls>1,wait_ms:1200}),done);
    manager.caption('接口通过索引优化后，响应时间降低到两百毫秒。');
    manager.pause(1400);await settled();expect(done).not.toHaveBeenCalled();
    manager.pause(3000);await settled();expect(calls).toBe(1);
    manager.pause(8000);await settled();expect(done).toHaveBeenCalledOnce();manager.pause(20000);expect(done).toHaveBeenCalledOnce();
  });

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
  it('语义完整且转写稳定后自动提交一次，无需等待最终句标记', async () => {
    const done = vi.fn();
    const manager = new InterviewTurnManager(
      async (body) => ({
        revision: body.revision,
        available: true,
        complete: true,
        wait_ms: 1200,
      }),
      done,
    );
    manager.caption('我通过增加索引降低了查询耗时。', false);
    manager.pause(500);
    await settled();
    expect(done).not.toHaveBeenCalled();
    // A stable partial result is enough; no provider-final marker is required.
    manager.caption('我通过增加索引降低了查询耗时。', false);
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
    manager.prediction('我负责了一个项目。', {
      revision: 1,
      available: true,
      complete: true,
      wait_ms: 800,
    });
    manager.pause(8000);
    expect(done).not.toHaveBeenCalled();
  });
  it('预分析结果提前到达时仍等待实际发声停止', () => {
    const done = vi.fn(),
      manager = new InterviewTurnManager(async () => null, done);
    manager.caption('以上就是优化方案。');
    manager.prediction('以上就是优化方案。', {
      revision: 1,
      available: true,
      complete: true,
      wait_ms: 800,
    });
    expect(done).not.toHaveBeenCalled();
    manager.pause(700);
    expect(done).not.toHaveBeenCalled();
    manager.pause(850);
    expect(done).toHaveBeenCalledOnce();
  });
  it('继续思考使既有完成预测失效，直到新的回答内容出现', async () => {
    const done = vi.fn(),
      manager = new InterviewTurnManager(
        async (body) => ({
          revision: body.revision,
          available: true,
          complete: true,
          wait_ms: 400,
        }),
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

describe('自动作答恢复', () => {
  it('判断超时后自动退避重试，无需用户提交', async () => {
    let count = 0;
    const done = vi.fn();
    const manager = new InterviewTurnManager(async (body) => {
      if (++count === 1) throw new Error('synthetic timeout');
      return {
        revision: body.revision,
        available: true,
        complete: true,
        wait_ms: 1200,
      };
    }, done);
    manager.caption('优化后响应时间从两秒降低到两百毫秒。');
    manager.pause(1200);
    await settled();
    expect(done).not.toHaveBeenCalled();
    manager.pause(2000);
    await settled();
    expect(count).toBe(1);
    manager.pause(3000);
    await settled();
    expect(done).toHaveBeenCalledOnce();
  });
  it('在首个重新发声的音频帧就取消迟到判断', async () => {
    let resolve!: (v: BoundaryVerdict) => void;
    let revision = 0;
    const done = vi.fn(),
      manager = new InterviewTurnManager((body) => {
        revision = body.revision;
        return new Promise((finish) => {
          resolve = finish;
        });
      }, done);
    manager.caption('我采用了缓存方案。');
    manager.pause(1500);
    await settled();
    manager.activity(); // No need to wait 160 ms for the next onResume event.
    resolve({ revision, available: true, complete: true, wait_ms: 800 });
    await settled();
    manager.pause(5000);
    expect(done).not.toHaveBeenCalled();
  });
  it('补识别可以恢复相同字幕，但不能接管已继续讲话的回答', () => {
    const done = vi.fn(),
      manager = new InterviewTurnManager(async () => null, done);
    manager.caption('我用索引降低了查询耗时。');
    manager.invalidateTranscript();
    manager.pause(3000);
    const revision = manager.checkpoint();
    manager.activity();
    expect(
      manager.recover(revision, {
        revision,
        transcript: '我用索引降低了查询耗时。',
        available: true,
        complete: true,
        wait_ms: 800,
      }),
    ).toBe(false);
    manager.pause(3000);
    const current = manager.checkpoint();
    expect(
      manager.recover(current, {
        revision: current,
        transcript: '我用索引降低了查询耗时。',
        available: true,
        complete: true,
        wait_ms: 800,
      }),
    ).toBe(true);
    expect(done).toHaveBeenCalledOnce();
  });
  it('快照不会停止录音，后续补充仍进入同一个回答', () => {
    const done = vi.fn(),
      vad = new VoiceActivity(16000, () => {}, done, { onPause: () => {} });
    vad.enabled = true;
    for (let n = 0; n < 8; n++) vad.push(new Float32Array(1600).fill(0.1));
    const snapshot = vad.snapshot()!;
    for (let n = 0; n < 5; n++) vad.push(new Float32Array(1600).fill(0.1));
    expect(vad.active).toBe(true);
    expect(done).not.toHaveBeenCalled();
    expect(vad.snapshot()!.samples.length).toBeGreaterThan(snapshot.samples.length);
    vad.flush();
    expect(done).toHaveBeenCalledOnce();
  });
});
