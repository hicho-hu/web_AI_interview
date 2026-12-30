import { expect, test } from '@playwright/test';

const owner = { id: '10000000', uid: '10000000', storage_owner_key: 'practice-owner', nickname: '合成测试', credits: 3 };
function sessionFixture(id: string) {
  return { id, status: 'IN_PROGRESS', max_rounds: 3, company_id: 'company', question_id: 'question', position_code: 'BACKEND_GENERAL', company: { name: '示例公司' }, question: { question_text: '如何设计兼容的接口？' }, rounds: [{ round_no: 1, question: '如何设计兼容的接口？', answer: null as string | null }], voice_enabled: true, report: null, closing_message: null as string | null };
}

test('真题文字草稿刷新后可恢复，提交失败复用原幂等键并展示结束语', async ({ page }) => {
  const session = sessionFixture('practice-draft');
  const attempts: Array<{ key?: string; body: unknown }> = [];
  let accept = false;
  await page.addInitScript((user) => sessionStorage.setItem('interview-session', JSON.stringify({ state: { token: 'synthetic', user, mode: 'live' }, version: 0 })), owner);
  await page.route('**/api/v1/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    let data: unknown = {};
    if (path.endsWith('/users/me')) data = owner;
    else if (path.includes('/experience-feedback')) data = { feedback: { id: 'feedback' }, dimensions: {} };
    else if (path.endsWith('/answers')) {
      attempts.push({ key: request.headers()['idempotency-key'], body: request.postDataJSON() });
      if (!accept) { await route.fulfill({ status: 503, json: { code: 'NETWORK_ERROR', message: 'synthetic outage' } }); return; }
      session.rounds[0].answer = request.postDataJSON().text;
      session.status = 'FINISHING'; session.closing_message = '感谢您参加本次大厂真题实操，祝您求职顺利。'; data = session;
    } else if (path.endsWith('/practice-draft')) data = session;
    await route.fulfill({ json: { code: 'OK', message: 'ok', data, request_id: 'practice-draft' } });
  });
  await page.goto('/question-bank/practice/practice-draft');
  const input = page.locator('#practice-answer');
  await input.fill('用户正在编辑的合成回答');
  await page.reload();
  await expect(input).toHaveValue('用户正在编辑的合成回答');
  await page.getByRole('button', { name: '结束作答', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '结束作答', exact: true }).click();
  await expect.poll(() => attempts.length).toBe(1);
  await expect(page.getByRole('button', { name: '结束作答', exact: true })).toBeEnabled();
  await page.reload();
  await expect(input).toHaveValue('用户正在编辑的合成回答');
  accept = true;
  await page.getByRole('button', { name: '结束作答', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '结束作答', exact: true }).click();
  await expect.poll(() => attempts.length).toBe(2);
  expect(attempts[1]).toEqual(attempts[0]);
  await expect(page.getByRole('region', { name: 'AI 面试官结束语' })).toContainText('祝您求职顺利');
  await expect(input).not.toBeVisible();
});

test('真题转写失败保留录音并复用已上传资产重新转写', async ({ page }) => {
  const session = sessionFixture('practice-asr-retry');
  let uploads = 0, attempts = 0;
  const keys: string[] = [];
  await page.addInitScript((user) => {
    sessionStorage.setItem('interview-session', JSON.stringify({ state: { token: 'synthetic', user, mode: 'live' }, version: 0 }));
    class OfflineSocket {
      constructor() { setTimeout(() => this.onerror?.(), 10); }
      onerror: (() => void) | null = null;
      onopen = null; onmessage = null; onclose = null;
      close() {}
    }
    Object.defineProperty(window, 'WebSocket', { value: OfflineSocket });
  }, owner);
  await page.route('**/api/v1/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    let data: unknown = {};
    if (path.endsWith('/users/me')) data = owner;
    else if (path.endsWith('/users/me/consents')) data = { items: [], policy_version: '1.0' };
    else if (path.endsWith('/practice-asr-retry')) data = session;
    else if (path.endsWith('/media/upload-url')) { uploads++; data = { asset_id: 'practice-audio', upload_url: '/api/v1/local-objects/practice-audio', method: 'PUT', headers: { 'Content-Type': request.postDataJSON().content_type }, expires_in: 600 }; }
    else if (path.endsWith('/transcriptions')) {
      attempts++; keys.push(request.headers()['idempotency-key']);
      expect(request.postDataJSON().asset_id).toBe('practice-audio');
      if (attempts === 1) { await route.fulfill({status: 503, json:{code:'TEMPORARY',message:'synthetic ASR failure'}}); return; }
      data = {text:'完成恢复转写。'};
    }
    await route.fulfill({json:{ code:'OK', message:'ok', data, request_id:'asr-retry' }});
  });
  await page.goto('/question-bank/practice/practice-asr-retry');
  await page.locator('#practice-answer').fill('已有文字');
  await page.getByRole('button', {name:'语音输入',exact:true}).click();
  const modal = page.getByRole('dialog',{name:'语音输入'});
  await modal.getByRole('checkbox').check();await modal.getByRole('button',{name:'开始录制',exact:true}).click();
  await expect(modal.getByRole('button',{name:'停止录制',exact:true})).toBeVisible();
  await page.waitForTimeout(700);
  await modal.getByRole('button',{name:'停止录制',exact:true}).click();
  await expect(modal.getByRole('button',{name:'重试转成文字',exact:true})).toBeVisible();
  expect(uploads).toBe(1);
  await modal.getByRole('button',{name:'重试转成文字',exact:true}).click();
  await expect(modal).not.toBeVisible();
  await expect(page.locator('#practice-answer')).toHaveValue('已有文字\n完成恢复转写。');
  expect(uploads).toBe(1);expect(attempts).toBe(2);expect(keys[0]).toBe(keys[1]);
});
