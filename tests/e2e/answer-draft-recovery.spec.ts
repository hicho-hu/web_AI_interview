import { expect, test } from '@playwright/test';
import type { Interview, User } from '../../src/types/domain';
import { defaultConfig } from '../../src/features/interviews/schema';

for (const recovery of ['reload', 'leave'] as const) test(`Web 面试 ${recovery} 后恢复已保存的回答及原幂等键`, async ({ page }) => {
  const user: User = {
    id: '10000000', uid: '10000000', storage_owner_key: 'draft-recovery-owner', nickname: '合成测试',
    status: 'ACTIVE', remaining_interviews: 3, created_at: new Date().toISOString(),
  };
  const row: Interview = {
    id: 'draft-recovery', mode: 'VOICE', job_profile_id: 'fixture-job', job_title: '回答恢复测试',
    config: { ...defaultConfig, mode: 'VOICE' }, status: 'READY', current_turn_no: 1,
    elapsed_seconds: 0, created_at: user.created_at, started_at: null, ended_at: null,
    resume_asset_id: null, report_task_id: null, prepare_task_id: null, overall_score: null,
    failure_code: null, version: 1,
    conversation_features: { streaming_answers: false, semantic_turn_completion: true, live_transcription: false },
    current_question: {
      id: 'first', turn_no: 1, turn_type: 'MAIN', main_index: 0, parent_turn_id: null,
      competency: '项目经验', question: '第一道合成测试问题', status: 'WAITING_ANSWER',
      transcript: null, task_id: null, question_audio: null, answer_media: null,
    },
  };
  const attempts: Array<{ key?: string; body: unknown }> = [];
  let uploadCount = 0, accept = false, lostStart = false;
  await page.addInitScript((owner) => {
    sessionStorage.setItem('interview-session', JSON.stringify({ state: { token: 'synthetic', user: owner, mode: 'live' }, version: 0 }));
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext(), oscillator = context.createOscillator(), gain = context.createGain();
      const destination = context.createMediaStreamDestination();
      gain.gain.value = 0;
      oscillator.frequency.value = 720;
      oscillator.connect(gain);
      gain.connect(destination);
      oscillator.start();
      await context.resume();
      (window as unknown as { testMicGain: GainNode }).testMicGain = gain;
      return destination.stream;
    };
  }, user);
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request(), path = new URL(request.url()).pathname;
    let data: unknown = { items: [], total: 0 };
    if (path.endsWith('/users/me')) data = user;
    else if (path.endsWith('/users/me/consents')) data = { policy_version: '1.0', items: [] };
    else if (path.endsWith('/draft-recovery/start') || path.endsWith('/draft-recovery/resume')) {
      row.status = 'IN_PROGRESS'; row.started_at ||= new Date().toISOString(); data = row;
      if (!lostStart) {
        lostStart = true;
        await route.fulfill({ status: 503, json: { code: 'TEMPORARY', message: 'synthetic lost start response' } });
        return;
      }
    } else if (path.endsWith('/draft-recovery/pause')) { row.status = 'PAUSED'; data = row; }
    else if (path.endsWith('/media/upload-url')) {
      if (request.postDataJSON().media_type !== 'AUDIO') {
        await route.fulfill({ status: 503, json: { code: 'TEMPORARY', message: 'synthetic archive upload failure' } });
        return;
      }
      uploadCount++;
      data = { asset_id: 'audio-fixture', upload_url: '/api/v1/local-objects/audio-fixture', method: 'PUT', headers: { 'Content-Type': 'audio/wav' }, expires_in: 600 };
    } else if (path.endsWith('/local-objects/audio-fixture')) {
      expect(request.postDataBuffer()!.length).toBeGreaterThan(16000);
      data = { uploaded: true };
    } else if (path.endsWith('/media/audio-fixture/complete')) data = { status: 'READY' };
    else if (path.endsWith('/turns/first/submit')) {
      attempts.push({ key: request.headers()['idempotency-key'], body: request.postDataJSON() });
      if (!accept) {
        await route.fulfill({ status: 503, json: { code: 'TEMPORARY', message: 'synthetic submission outage' } });
        return;
      }
      data = { task_id: 'fixture-task', processing_status: 'SUBMITTED' };
      row.current_question = { ...row.current_question!, id: 'second', turn_no: 2, main_index: 1, question: '第二道合成测试问题' };
      row.current_turn_no = 2;
    } else if (path.endsWith('/interviews/draft-recovery')) data = row;
    await route.fulfill({ json: { code: 'OK', data, message: 'ok', request_id: 'draft-fixture' } });
  });
  await page.goto('/interviews/draft-recovery/room');
  await page.getByRole('checkbox', { name: /我同意全程录制/ }).check();
  await page.getByRole('button', { name: '开始面试并全程录制' }).click();
  await expect.poll(() => row.status).toBe('PAUSED');
  await page.getByRole('button', { name: '重新授权并继续面试' }).click();
  await expect(page.getByRole('heading', { name: /面试官正在聆听/ })).toBeVisible();
  await page.evaluate(async () => {
    const gain = (window as unknown as { testMicGain: GainNode }).testMicGain;
    gain.gain.value = 0.006;
    await new Promise((resolve) => setTimeout(resolve, 1000));
    gain.gain.value = 0;
  });
  await page.getByRole('button', { name: '回答完毕，提交答案', exact: true }).click();
  await expect.poll(() => attempts.length).toBe(2);
  await expect(page.getByRole('button', { name: '重试这段回答' })).toBeVisible();
  expect(uploadCount).toBe(1);
  expect(attempts[1]).toEqual(attempts[0]);
  if (recovery === 'leave') {
    await page.getByRole('link', { name: '我的面试', exact: true }).click();
    await page.getByRole('button', { name: '暂停离开', exact: true }).click();
    await expect(page).toHaveURL(/\/history$/);
    expect(row.status).toBe('PAUSED');
    expect(attempts.length).toBeGreaterThanOrEqual(2);
    await page.goto('/interviews/draft-recovery/room');
  } else {
    page.on('dialog', (dialog) => dialog.accept());
    await page.reload();
  }
  const priorAttempts = attempts.length;
  accept = true;
  await page.getByRole('checkbox', { name: /我同意全程录制/ }).check();
  await page.getByRole('button', { name: '重新授权并继续面试' }).click();
  await expect.poll(() => attempts.length).toBe(priorAttempts + 1);
  expect(attempts.at(-1)).toEqual(attempts[0]);
  expect(uploadCount).toBe(1);
  await expect(page.locator('.conversation-question')).toContainText('第二道合成测试问题');
});
