import { test, expect } from '@playwright/test';
test('真题语音输入在停止录音前显示文字，停止后可编辑且不会自动提交', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    sessionStorage.setItem(
      'interview-session',
      JSON.stringify({
        state: {
          token: 'practice-fixture',
          user: { id: '10000000', uid: '10000000', nickname: '测试用户', credits: 3 },
          mode: 'live',
        },
        version: 0,
      }),
    );
    class Socket {
      static OPEN = 1;
      readyState = 1;
      bufferedAmount = 0;
      onopen: (() => void) | null = null;
      onmessage: ((event: { data: string }) => void) | null = null;
      onerror = null;
      onclose = null;
      captioned = false;
      constructor() {
        setTimeout(() => this.onopen?.(), 20);
      }
      send(data: string | Uint8Array) {
        const emit = (event: unknown) => this.onmessage?.({ data: JSON.stringify(event) });
        if (typeof data === 'string') {
          const e = JSON.parse(data);
          if (e.token) setTimeout(() => emit({ type: 'ready' }), 10);
          if (e.type === 'finish')
            setTimeout(
              () =>
                emit({
                  type: 'complete',
                  transcript_id: 'synthetic',
                  text: '我负责接口设计，并通过测试验证了兼容性。',
                }),
              10,
            );
        } else if (!this.captioned) {
          this.captioned = true;
          emit({ type: 'caption', text: '我负责接口设计', final: false });
        }
      }
      close() {
        this.readyState = 3;
      }
    }
    Object.defineProperty(window, 'WebSocket', { value: Socket });
  });
  let uploads = 0,
    answers = 0;
  const session = {
    id: 'practice-caption',
    status: 'IN_PROGRESS',
    max_rounds: 3,
    company_id: 'company',
    question_id: 'question',
    position_code: 'BACKEND_GENERAL',
    company: { name: '示例公司' },
    question: { question_text: '如何设计兼容的接口？' },
    rounds: [{ round_no: 1, question: '如何设计兼容的接口？', answer: null }],
    voice_enabled: true,
    report: null,
  };
  await page.route('**/api/v1/**', async (r) => {
    const path = new URL(r.request().url()).pathname;
    if (path.endsWith('/answers')) answers++;
    if (path.endsWith('/media/upload-url')) uploads++;
    const data = path.endsWith('/users/me/consents')
      ? { items: [], policy_version: '1.0' }
      : path.includes('/question-practice/sessions/')
        ? session
        : path.endsWith('/users/me')
          ? { id: '10000000', uid: '10000000', nickname: '测试用户', credits: 3 }
          : {};
    await r.fulfill({ json: { code: 'OK', message: 'ok', data, request_id: 'practice-live-caption-browser' } });
  });
  await page.goto('/question-bank/practice/practice-caption');
  await page.getByRole('button', { name: '语音输入', exact: true }).click();
  const modal = page.getByRole('dialog', { name: '语音输入' });
  await modal.getByRole('checkbox').check();
  await modal.getByRole('button', { name: '开始录制', exact: true }).click();
  await expect(modal.locator('.practice-live-caption')).toContainText('我负责接口设计');
  expect(answers).toBe(0);
  expect(uploads).toBe(0);
  await modal.getByRole('button', { name: '停止录制', exact: true }).click();
  await expect(modal).not.toBeVisible();
  const answer = page.locator('#practice-answer');
  await expect(answer).toHaveValue('我负责接口设计，并通过测试验证了兼容性。');
  await answer.fill('用户编辑后的回答');
  expect(answers).toBe(0);
  expect(uploads).toBe(0);
  expect(errors).toEqual([]);
});
